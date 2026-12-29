#include <jni.h>
#include <pthread.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define BW_CMD_QUEUE_CAP 64u

static pthread_mutex_t g_cmd_mu = PTHREAD_MUTEX_INITIALIZER;
static char *g_cmd_ring[BW_CMD_QUEUE_CAP];
static size_t g_cmd_head = 0u;
static size_t g_cmd_count = 0u;

void bloodwork_push_cmd(const uint8_t *data, size_t len) {
    if (!data || len == 0u) return;
    char *copy = malloc(len + 1u);
    if (!copy) return;
    memcpy(copy, data, len);
    copy[len] = '\0';

    pthread_mutex_lock(&g_cmd_mu);
    if (g_cmd_count < BW_CMD_QUEUE_CAP) {
        size_t idx = (g_cmd_head + g_cmd_count) % BW_CMD_QUEUE_CAP;
        g_cmd_ring[idx] = copy;
        g_cmd_count += 1u;
    } else {
        // Drop oldest command if queue overflows.
        free(g_cmd_ring[g_cmd_head]);
        g_cmd_ring[g_cmd_head] = copy;
        g_cmd_head = (g_cmd_head + 1u) % BW_CMD_QUEUE_CAP;
    }
    pthread_mutex_unlock(&g_cmd_mu);
}

static jstring bloodwork_native_poll_cmd(JNIEnv *env, jclass cls) {
    (void)cls;
    char *msg = NULL;
    pthread_mutex_lock(&g_cmd_mu);
    if (g_cmd_count > 0u) {
        msg = g_cmd_ring[g_cmd_head];
        g_cmd_ring[g_cmd_head] = NULL;
        g_cmd_head = (g_cmd_head + 1u) % BW_CMD_QUEUE_CAP;
        g_cmd_count -= 1u;
    }
    pthread_mutex_unlock(&g_cmd_mu);
    if (!msg) return NULL;
    jstring out = (*env)->NewStringUTF(env, msg);
    free(msg);
    return out;
}

int32_t bloodwork_register_bridge(uint64_t java_vm) {
    JavaVM *vm = (JavaVM *)(uintptr_t)java_vm;
    JNIEnv *env = NULL;
    if ((*vm)->GetEnv(vm, (void **)&env, JNI_VERSION_1_6) != JNI_OK) return JNI_ERR;
    jclass cls = (*env)->FindClass(env, "io/bloodwork/app/MainActivity");
    if (!cls) return JNI_ERR;
    const JNINativeMethod methods[] = {
        {"nativePollCmd", "()Ljava/lang/String;", (void *)bloodwork_native_poll_cmd},
    };
    if ((*env)->RegisterNatives(env, cls, methods, 1) != JNI_OK) return JNI_ERR;
    return JNI_VERSION_1_6;
}
