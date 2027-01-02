#include <jni.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define HEEM_CMD_INIT_CAP 64u
#define HEEM_CMD_MAX_CAP  4096u

typedef struct {
    uint8_t *data;
    size_t len;
} HeemCmdItem;

static pthread_mutex_t g_cmd_mu = PTHREAD_MUTEX_INITIALIZER;
static HeemCmdItem *g_cmd_ring = NULL;
static size_t g_cmd_cap = 0u;
static size_t g_cmd_head = 0u;
static size_t g_cmd_count = 0u;

static int heem_cmd_grow_locked(void) {
    size_t new_cap = (g_cmd_cap == 0u) ? HEEM_CMD_INIT_CAP : (g_cmd_cap * 2u);
    if (new_cap > HEEM_CMD_MAX_CAP) return 0;
    HeemCmdItem *next = malloc(new_cap * sizeof(HeemCmdItem));
    if (!next) return 0;
    for (size_t i = 0u; i < g_cmd_count; i += 1u) {
        next[i] = g_cmd_ring[(g_cmd_head + i) % g_cmd_cap];
    }
    free(g_cmd_ring);
    g_cmd_ring = next;
    g_cmd_cap = new_cap;
    g_cmd_head = 0u;
    return 1;
}

void heem_clear_cmds(void) {
    pthread_mutex_lock(&g_cmd_mu);
    if (g_cmd_ring) {
        for (size_t i = 0u; i < g_cmd_count; i += 1u) {
            size_t idx = (g_cmd_head + i) % g_cmd_cap;
            free(g_cmd_ring[idx].data);
            g_cmd_ring[idx].data = NULL;
            g_cmd_ring[idx].len = 0u;
        }
    }
    g_cmd_head = 0u;
    g_cmd_count = 0u;
    pthread_mutex_unlock(&g_cmd_mu);
}

void heem_push_cmd(const uint8_t *data, size_t len) {
    if (!data || len == 0u) return;
    uint8_t *copy = malloc(len);
    if (!copy) return;
    memcpy(copy, data, len);

    pthread_mutex_lock(&g_cmd_mu);
    if (g_cmd_count >= g_cmd_cap) {
        if (!heem_cmd_grow_locked()) {
            pthread_mutex_unlock(&g_cmd_mu);
            free(copy);
            return;
        }
    }
    size_t idx = (g_cmd_head + g_cmd_count) % g_cmd_cap;
    g_cmd_ring[idx].data = copy;
    g_cmd_ring[idx].len = len;
    g_cmd_count += 1u;
    pthread_mutex_unlock(&g_cmd_mu);
}

static jbyteArray heem_native_poll_cmd(JNIEnv *env, jclass cls) {
    (void)cls;
    HeemCmdItem item = {NULL, 0u};
    pthread_mutex_lock(&g_cmd_mu);
    if (g_cmd_count > 0u && g_cmd_ring) {
        item = g_cmd_ring[g_cmd_head];
        g_cmd_ring[g_cmd_head].data = NULL;
        g_cmd_ring[g_cmd_head].len = 0u;
        g_cmd_head = (g_cmd_head + 1u) % g_cmd_cap;
        g_cmd_count -= 1u;
    }
    pthread_mutex_unlock(&g_cmd_mu);
    if (!item.data || item.len == 0u) return NULL;
    jbyteArray out = (*env)->NewByteArray(env, (jsize)item.len);
    if (out) {
        (*env)->SetByteArrayRegion(env, out, 0, (jsize)item.len, (const jbyte *)item.data);
    }
    free(item.data);
    return out;
}

int32_t heem_register_bridge(uint64_t java_vm) {
    JavaVM *vm = (JavaVM *)(uintptr_t)java_vm;
    JNIEnv *env = NULL;
    if ((*vm)->GetEnv(vm, (void **)&env, JNI_VERSION_1_6) != JNI_OK) return JNI_ERR;
    jclass cls = (*env)->FindClass(env, "io/heem/app/MainActivity");
    if (!cls) return JNI_ERR;
    const JNINativeMethod methods[] = {
        {"nativePollCmd", "()[B", (void *)heem_native_poll_cmd},
    };
    if ((*env)->RegisterNatives(env, cls, methods, 1) != JNI_OK) return JNI_ERR;
    return JNI_VERSION_1_6;
}
