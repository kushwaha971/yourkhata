package `in`.yourkhata.app

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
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

  /**
   * A CSV export as a real `.csv` file: written to the app's cache and handed
   * to the share sheet, so WhatsApp sends a file the accountant opens in
   * Excel, and Drive or Files saves it. Older shares are cleared first.
   */
  @ReactMethod
  fun shareFile(text: String, filename: String, mime: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(false)
    try {
      val dir = File(ctx.cacheDir, "exports").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
      val safe = filename.replace(Regex("[^A-Za-z0-9._-]"), "-").ifBlank { "export.csv" }
      val file = File(dir, safe)
      file.writeText(text, Charsets.UTF_8)
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.photos", file)
      val send = Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, uri)
        .putExtra(Intent.EXTRA_SUBJECT, safe).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      activity.startActivity(Intent.createChooser(send, safe).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("share_failed", e.message, e)
    }
  }

  /**
   * One contact through Android's own contact picker. The picker grants this
   * app the one row the shopkeeper chose, so the app never asks for (or
   * holds) the contacts permission. Resolves {name, phone} or null.
   */
  @ReactMethod
  fun pickContact(promise: Promise) {
    e2eFile("e2e-contact.txt")?.let { f ->
      val (n, ph) = f.readText().trim().split("|", limit = 2).let { it[0] to it.getOrElse(1) { "" } }
      f.delete()
      return promise.resolve(Arguments.createMap().apply { putString("name", n); putString("phone", ph) })
    }
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(null)
    pending?.resolve(null)
    pending = promise
    try {
      activity.startActivityForResult(Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI), CONTACT)
    } catch (e: Exception) {
      pending = null
      promise.reject("no_app", e.message, e)
    }
  }

  /**
   * One spreadsheet through Android's own file picker (CSV or Excel), copied
   * into the cache so the upload reads a plain file. No storage permission.
   */
  @ReactMethod
  fun pickDocument(promise: Promise) {
    e2eFile("e2e-import.csv")?.let { f ->
      val out = File(File(ctx.cacheDir, "imports").apply { mkdirs() }, "students.csv")
      f.copyTo(out, overwrite = true); f.delete()
      return promise.resolve(Arguments.createMap().apply {
        putString("uri", Uri.fromFile(out).toString()); putString("name", out.name)
        putString("type", "text/csv"); putDouble("size", out.length().toDouble())
      })
    }
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(null)
    pending?.resolve(null)
    pending = promise
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
      .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("text/csv", "text/comma-separated-values", "text/plain",
        "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
    try {
      activity.startActivityForResult(intent, DOCUMENT)
    } catch (e: Exception) {
      pending = null
      promise.reject("no_app", e.message, e)
    }
  }

  private var printView: android.webkit.WebView? = null

  /**
   * Prints a page the app drew (labels) through Android's own print service:
   * any printer the phone knows (Wi-Fi, Bluetooth via its plugin, or Save as
   * PDF). `paper` is "labels50" (a 50 × 25 mm roll, one label a page) or "a4".
   */
  @ReactMethod
  fun printHtml(html: String, jobName: String, paper: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity ?: return promise.resolve(false)
    activity.runOnUiThread {
      try {
        val view = android.webkit.WebView(activity)
        printView = view
        view.webViewClient = object : android.webkit.WebViewClient() {
          override fun onPageFinished(v: android.webkit.WebView, url: String?) {
            val pm = activity.getSystemService(android.content.Context.PRINT_SERVICE) as android.print.PrintManager
            val media = if (paper == "labels50")
              android.print.PrintAttributes.MediaSize("yk_labels50", "50 × 25 mm", 1969, 984).asLandscape()
            else android.print.PrintAttributes.MediaSize.ISO_A4
            val attrs = android.print.PrintAttributes.Builder().setMediaSize(media)
              .setMinMargins(android.print.PrintAttributes.Margins.NO_MARGINS).build()
            pm.print(jobName, v.createPrintDocumentAdapter(jobName), attrs)
            if (BuildConfig.DEBUG) File(ctx.filesDir, "e2e-printed.html").writeText(html)
            promise.resolve(true)
          }
        }
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
      } catch (e: Exception) {
        promise.reject("print_failed", e.message, e)
      }
    }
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
    if (requestCode == DOCUMENT) {
      val promise = pending ?: return
      pending = null
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) return promise.resolve(null)
      try {
        var name = "import.csv"
        ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
          if (c.moveToFirst()) c.getString(0)?.let { name = it }
        }
        val type = ctx.contentResolver.getType(uri) ?: "text/csv"
        val dir = File(ctx.cacheDir, "imports").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
        val out = File(dir, name.replace(Regex("[^A-Za-z0-9._-]"), "-"))
        ctx.contentResolver.openInputStream(uri).use { input -> FileOutputStream(out).use { input?.copyTo(it) } }
        promise.resolve(Arguments.createMap().apply {
          putString("uri", Uri.fromFile(out).toString()); putString("name", name)
          putString("type", type); putDouble("size", out.length().toDouble())
        })
      } catch (e: Exception) {
        promise.reject("unreadable", e.message, e)
      }
      return
    }
    if (requestCode == CONTACT) {
      val promise = pending ?: return
      pending = null
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) return promise.resolve(null)
      try {
        val cols = arrayOf(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, ContactsContract.CommonDataKinds.Phone.NUMBER)
        ctx.contentResolver.query(uri, cols, null, null, null).use { c ->
          if (c == null || !c.moveToFirst()) return promise.resolve(null)
          promise.resolve(Arguments.createMap().apply {
            putString("name", c.getString(0) ?: "")
            putString("phone", c.getString(1) ?: "")
          })
        }
      } catch (e: Exception) {
        promise.reject("unreadable", e.message, e)
      }
      return
    }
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
    private const val CONTACT = 6503
    private const val DOCUMENT = 6504
    private const val MAX_SIDE = 1600
  }
}
