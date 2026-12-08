package `in`.yourkhata.app

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.FileProvider
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import java.io.File
import java.io.FileOutputStream

/**
 * ADR-065: scanning and photos through Android's own screens. Google's code
 * scanner draws the camera inside Play services, so this app never holds the
 * camera permission; the system photo picker and the phone's camera app need
 * no storage permission. Every photo is scaled to [MAX_SIDE] and re-encoded as
 * JPEG before it leaves, so a 12 MP picture fits the server's 2 MB cap.
 */
class YkMediaModule(private val ctx: ReactApplicationContext) :
  ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private var pending: Promise? = null
  private var captureFile: File? = null

  init { ctx.addActivityEventListener(this) }

  override fun getName() = "YkMedia"

  @ReactMethod
  fun canScan(promise: Promise) {
    promise.resolve(GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) == ConnectionResult.SUCCESS)
  }

  @ReactMethod
  fun scan(promise: Promise) {
    e2eFile("e2e-scan.txt")?.let { f -> promise.resolve(f.readText().trim().also { f.delete() }); return }
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(null)
    val options = GmsBarcodeScannerOptions.Builder()
      .setBarcodeFormats(Barcode.FORMAT_ALL_FORMATS)
      .enableAutoZoom()
      .build()
    GmsBarcodeScanning.getClient(activity, options).startScan()
      .addOnSuccessListener { promise.resolve(it.rawValue) }
      .addOnCanceledListener { promise.resolve(null) }
      .addOnFailureListener { promise.reject("scan_failed", it.message, it) }
  }

  /** `source` is "library" (the system photo picker) or "camera". */
  @ReactMethod
  fun pickPhoto(source: String, promise: Promise) {
    e2eFile("e2e-photo.jpg")?.let { f ->
      pending = promise
      captureFile = null
      onActivityResult(reactApplicationContext.currentActivity ?: return promise.resolve(null), LIBRARY, Activity.RESULT_OK, Intent().setData(Uri.fromFile(f)))
      f.delete()
      return
    }
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(null)
    pending?.resolve(null)
    pending = promise
    val intent = if (source == "camera") {
      val file = File(File(ctx.cacheDir, "photos").apply { mkdirs() }, "capture-${System.currentTimeMillis()}.jpg")
      captureFile = file
      Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        .putExtra(MediaStore.EXTRA_OUTPUT, FileProvider.getUriForFile(ctx, "${ctx.packageName}.photos", file))
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } else {
      ActivityResultContracts.PickVisualMedia().createIntent(
        ctx, PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }
    try {
      activity.startActivityForResult(intent, if (source == "camera") CAMERA else LIBRARY)
    } catch (e: Exception) {
      pending = null
      promise.reject("no_app", e.message, e)
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != CAMERA && requestCode != LIBRARY) return
    val promise = pending ?: return
    pending = null
    if (resultCode != Activity.RESULT_OK) return promise.resolve(null)
    val source: Uri? = if (requestCode == CAMERA) captureFile?.let { Uri.fromFile(it) } else data?.data
    if (source == null) return promise.resolve(null)
    try {
      val out = File(File(ctx.cacheDir, "photos").apply { mkdirs() }, "photo-${System.currentTimeMillis()}.jpg")
      val bitmap = scaled(decode(source))
      FileOutputStream(out).use { bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it) }
      captureFile?.delete()
      promise.resolve(Arguments.createMap().apply {
        putString("uri", Uri.fromFile(out).toString())
        putString("name", out.name)
        putString("type", "image/jpeg")
        putDouble("size", out.length().toDouble())
      })
    } catch (e: Exception) {
      promise.reject("unreadable", e.message, e)
    }
  }

  /**
   * Debug builds only: the emulator harness cannot drive Play services' scanner
   * or the system picker, so it leaves the answer in the app's files directory
   * (`adb shell run-as … `) and this returns it once, as the real screen would.
   * A release build never reads it.
   */
  private fun e2eFile(name: String): File? =
    if (BuildConfig.DEBUG) File(ctx.filesDir, name).takeIf { it.exists() } else null

  override fun onNewIntent(intent: Intent) {}

  private fun decode(uri: Uri): Bitmap =
    if (Build.VERSION.SDK_INT >= 28) {
      // ImageDecoder applies the photo's EXIF rotation; BitmapFactory does not.
      ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.contentResolver, uri)) { d, info, _ ->
        val side = maxOf(info.size.width, info.size.height)
        if (side > MAX_SIDE) d.setTargetSampleSize(side / MAX_SIDE)
        d.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
      }
    } else {
      ctx.contentResolver.openInputStream(uri).use { BitmapFactory.decodeStream(it) }
        ?: throw IllegalArgumentException("not an image")
    }

  private fun scaled(b: Bitmap): Bitmap {
    val side = maxOf(b.width, b.height)
    if (side <= MAX_SIDE) return b
    val k = MAX_SIDE.toFloat() / side
    return Bitmap.createScaledBitmap(b, (b.width * k).toInt(), (b.height * k).toInt(), true)
  }

  companion object {
    private const val CAMERA = 6501
    private const val LIBRARY = 6502
    private const val MAX_SIDE = 1600
  }
}
