package io.heem.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.annotation.NonNull;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.barcode.BarcodeScanner;
import com.google.mlkit.vision.barcode.BarcodeScannerOptions;
import com.google.mlkit.vision.barcode.BarcodeScanning;
import com.google.mlkit.vision.barcode.common.Barcode;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public final class FoodScannerActivity extends ComponentActivity {
    public static final String EXTRA_MODE = "mode";
    public static final String MODE_BARCODE = "barcode";
    public static final String MODE_LABEL = "label";

    public static final String RES_KIND = "kind";
    public static final String RES_BARCODE = "barcode";
    public static final String RES_OCR_TEXT = "ocr_text";
    public static final String RES_IMAGE_FILE = "image_file";
    public static final String RES_MESSAGE = "message";

    private static final int REQ_CAMERA = 8201;

    private String mode = MODE_BARCODE;
    private PreviewView previewView;
    private TextView titleView;
    private TextView hintView;
    private Button actionBtn;
    private ImageCapture imageCapture;
    private ExecutorService cameraExec;
    private BarcodeScanner barcodeScanner;
    private TextRecognizer textRecognizer;
    private final AtomicBoolean finished = new AtomicBoolean(false);
    private final AtomicBoolean capturing = new AtomicBoolean(false);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String reqMode = getIntent().getStringExtra(EXTRA_MODE);
        if (MODE_LABEL.equals(reqMode)) mode = MODE_LABEL;

        cameraExec = Executors.newSingleThreadExecutor();
        buildUi();
        updateModeUi();

        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else {
            requestPermissions(new String[] { Manifest.permission.CAMERA }, REQ_CAMERA);
        }
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        previewView = new PreviewView(this);
        root.addView(previewView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));

        LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackgroundColor(Color.argb(190, 12, 14, 18));
        topBar.setPadding(dp(16), dp(42), dp(16), dp(14));

        titleView = new TextView(this);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        topBar.addView(titleView, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        Button cancelBtn = new Button(this);
        cancelBtn.setText("Cancel");
        cancelBtn.setTextColor(Color.WHITE);
        cancelBtn.setBackgroundColor(Color.TRANSPARENT);
        cancelBtn.setOnClickListener(v -> finishCancel());
        topBar.addView(cancelBtn);

        FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP
        );
        root.addView(topBar, topLp);

        LinearLayout bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        bottomBar.setGravity(Gravity.CENTER_HORIZONTAL);
        bottomBar.setBackgroundColor(Color.argb(200, 12, 14, 18));
        bottomBar.setPadding(dp(18), dp(14), dp(18), dp(28));

        hintView = new TextView(this);
        hintView.setTextColor(Color.rgb(200, 206, 214));
        hintView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        hintView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams hintLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        hintLp.bottomMargin = dp(12);
        bottomBar.addView(hintView, hintLp);

        actionBtn = new Button(this);
        actionBtn.setAllCaps(false);
        actionBtn.setTextColor(Color.WHITE);
        actionBtn.setBackgroundColor(Color.rgb(224, 82, 82));
        actionBtn.setPadding(dp(24), dp(12), dp(24), dp(12));
        actionBtn.setOnClickListener(v -> {
            if (MODE_BARCODE.equals(mode)) {
                mode = MODE_LABEL;
                updateModeUi();
                startCamera();
            } else {
                captureLabel();
            }
        });
        bottomBar.addView(actionBtn, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        FrameLayout.LayoutParams botLp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM
        );
        root.addView(bottomBar, botLp);
        setContentView(root);
    }

    private void updateModeUi() {
        if (MODE_BARCODE.equals(mode)) {
            titleView.setText("Scan Barcode");
            hintView.setText("Point at a UPC or EAN barcode");
            actionBtn.setText("Switch to Label Scan");
            actionBtn.setEnabled(true);
        } else {
            titleView.setText("Scan Nutrition Label");
            hintView.setText("Frame the Nutrition Facts panel clearly");
            actionBtn.setText("Capture Label");
            actionBtn.setEnabled(true);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                startCamera();
            } else {
                finishError("Camera permission denied");
            }
        }
    }

    private void startCamera() {
        ListenableFuture<ProcessCameraProvider> fut = ProcessCameraProvider.getInstance(this);
        fut.addListener(() -> {
            try {
                ProcessCameraProvider provider = fut.get();
                provider.unbindAll();

                Preview preview = new Preview.Builder().build();
                preview.setSurfaceProvider(previewView.getSurfaceProvider());

                if (MODE_BARCODE.equals(mode)) {
                    if (barcodeScanner == null) {
                        BarcodeScannerOptions opts = new BarcodeScannerOptions.Builder()
                                .setBarcodeFormats(
                                        Barcode.FORMAT_EAN_13,
                                        Barcode.FORMAT_EAN_8,
                                        Barcode.FORMAT_UPC_A,
                                        Barcode.FORMAT_UPC_E
                                ).build();
                        barcodeScanner = BarcodeScanning.getClient(opts);
                    }
                    ImageAnalysis analysis = new ImageAnalysis.Builder()
                            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                            .build();
                    analysis.setAnalyzer(cameraExec, this::analyzeBarcodeFrame);
                    provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis);
                } else {
                    imageCapture = new ImageCapture.Builder()
                            .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                            .build();
                    provider.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, imageCapture);
                }
            } catch (Exception e) {
                finishError("Could not start camera: " + e.getMessage());
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void analyzeBarcodeFrame(@NonNull ImageProxy proxy) {
        if (finished.get() || proxy.getImage() == null) {
            proxy.close();
            return;
        }
        InputImage img = InputImage.fromMediaImage(proxy.getImage(), proxy.getImageInfo().getRotationDegrees());
        barcodeScanner.process(img)
                .addOnSuccessListener(barcodes -> {
                    if (finished.get()) return;
                    for (Barcode bc : barcodes) {
                        String val = bc.getRawValue();
                        if (val != null && !val.trim().isEmpty()) {
                            String digits = val.replaceAll("\\D+", "");
                            if (!digits.isEmpty() && finished.compareAndSet(false, true)) {
                                Intent res = new Intent();
                                res.putExtra(RES_KIND, "barcode");
                                res.putExtra(RES_BARCODE, digits);
                                setResult(RESULT_OK, res);
                                finish();
                                return;
                            }
                        }
                    }
                })
                .addOnCompleteListener(t -> proxy.close());
    }

    private void captureLabel() {
        if (imageCapture == null || !capturing.compareAndSet(false, true)) return;
        actionBtn.setEnabled(false);
        actionBtn.setText("Processing...");
        imageCapture.takePicture(cameraExec, new ImageCapture.OnImageCapturedCallback() {
            @Override
            public void onCaptureSuccess(@NonNull ImageProxy image) {
                try {
                    ByteBuffer buf = image.getPlanes()[0].getBuffer();
                    byte[] bytes = new byte[buf.remaining()];
                    buf.get(bytes);
                    int rot = image.getImageInfo().getRotationDegrees();
                    image.close();

                    Bitmap raw = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                    if (raw == null) {
                        finishError("Could not decode captured photo");
                        return;
                    }
                    Bitmap rotated = rotateIfNeeded(raw, rot);
                    Bitmap scaled = scaleMax(rotated, 1024);

                    File outFile = new File(getCacheDir(), "scan_label_tmp.jpg");
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        scaled.compress(Bitmap.CompressFormat.JPEG, 82, fos);
                    }

                    if (textRecognizer == null) {
                        textRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                    }
                    InputImage mlImg = InputImage.fromBitmap(scaled, 0);
                    textRecognizer.process(mlImg)
                            .addOnSuccessListener(text -> {
                                String ocr = text != null && text.getText() != null ? text.getText() : "";
                                finishLabel(outFile.getAbsolutePath(), ocr);
                            })
                            .addOnFailureListener(err -> finishLabel(outFile.getAbsolutePath(), ""));
                } catch (Exception e) {
                    finishError("Label capture failed: " + e.getMessage());
                }
            }

            @Override
            public void onError(@NonNull ImageCaptureException exc) {
                finishError("Capture error: " + exc.getMessage());
            }
        });
    }

    private static Bitmap rotateIfNeeded(Bitmap bmp, int deg) {
        if (deg == 0) return bmp;
        Matrix m = new Matrix();
        m.postRotate(deg);
        Bitmap out = Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
        if (out != bmp) bmp.recycle();
        return out;
    }

    private static Bitmap scaleMax(Bitmap bmp, int maxSide) {
        int w = bmp.getWidth();
        int h = bmp.getHeight();
        if (w <= maxSide && h <= maxSide) return bmp;
        float s = (float) maxSide / (float) Math.max(w, h);
        int nw = Math.max(1, Math.round(w * s));
        int nh = Math.max(1, Math.round(h * s));
        Bitmap out = Bitmap.createScaledBitmap(bmp, nw, nh, true);
        if (out != bmp) bmp.recycle();
        return out;
    }

    private void finishLabel(String imagePath, String ocrText) {
        if (!finished.compareAndSet(false, true)) return;
        Intent res = new Intent();
        res.putExtra(RES_KIND, "label");
        res.putExtra(RES_IMAGE_FILE, imagePath);
        res.putExtra(RES_OCR_TEXT, ocrText);
        setResult(RESULT_OK, res);
        finish();
    }

    private void finishCancel() {
        if (!finished.compareAndSet(false, true)) return;
        setResult(RESULT_CANCELED);
        finish();
    }

    private void finishError(String msg) {
        if (!finished.compareAndSet(false, true)) return;
        Intent res = new Intent();
        res.putExtra(RES_KIND, "error");
        res.putExtra(RES_MESSAGE, msg != null ? msg : "Scan error");
        setResult(RESULT_OK, res);
        finish();
    }

    @Override
    protected void onDestroy() {
        if (barcodeScanner != null) barcodeScanner.close();
        if (textRecognizer != null) textRecognizer.close();
        if (cameraExec != null) cameraExec.shutdownNow();
        super.onDestroy();
    }
}
