import AVFoundation
import CoreGraphics
import CoreImage
import ExpoModulesCore
import Foundation
import ImageIO
import PDFKit

/// Errors surfaced to JavaScript with Turkish messages.
enum MandalinMediaError: LocalizedError {
  case badPath
  case noTrack
  case unknownPreset(String)
  case presetUnavailable
  case fileTypeUnsupported
  case exportFailed(String)
  case gifFailed
  case invalidRange
  case pdfUnreadable
  case pdfLocked
  case pageOutOfRange
  case renderFailed
  case imageUnreadable
  case encodeFailed
  case unsupportedImageType

  var errorDescription: String? {
    switch self {
    case .badPath: return "Geçersiz dosya yolu"
    case .noTrack: return "Dosyada işlenecek ses veya görüntü yok"
    case .unknownPreset(let key): return "Bilinmeyen kalite ayarı: \(key)"
    case .presetUnavailable: return "Bu kalite ayarı bu dosyada kullanılamıyor"
    case .fileTypeUnsupported: return "Bu çıktı biçimi bu kalite ayarıyla desteklenmiyor"
    case .exportFailed(let reason): return "Dışa aktarma başarısız: \(reason)"
    case .gifFailed: return "GIF oluşturulamadı"
    case .invalidRange: return "Kırpma aralığı geçersiz: bitiş başlangıçtan sonra olmalı"
    case .pdfUnreadable: return "PDF açılamadı"
    case .pdfLocked: return "PDF parolalı; önce parolasını kaldır"
    case .pageOutOfRange: return "Sayfa PDF'in dışında"
    case .renderFailed: return "PDF sayfası çizilemedi"
    case .imageUnreadable: return "Görsel okunamadı"
    case .encodeFailed: return "Görsel kaydedilemedi"
    case .unsupportedImageType: return "Bu biçim bu cihazda kaydedilemiyor"
    }
  }
}

// MARK: - Records (JavaScript-facing option and result shapes)

struct ProbeResult: Record {
  @Field var durationSec: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  @Field var hasVideo: Bool = false
  @Field var hasAudio: Bool = false
}

/// A rectangle in the oriented frame, normalized to 0…1 with a top-left origin.
struct RedactRect: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  /// black | blur
  @Field var style: String = "black"
}

struct ExportOptions: Record {
  /// passthrough | highest | medium | low | 640 | 960 | 1280 | 1920 | m4a
  @Field var preset: String = "passthrough"
  /// mp4 | mov | m4a
  @Field var fileType: String = "mp4"
  /// Negative values mean "from the start" / "to the end".
  @Field var startSec: Double = -1
  @Field var endSec: Double = -1
  @Field var dropVideo: Bool = false
  @Field var dropAudio: Bool = false
  /// Playback rate: 0.25 … 4. Audio is time-stretched with a pitch-preserving algorithm.
  @Field var speed: Double = 1
  /// Regions to black out or blur over the whole clip.
  @Field var redact: [RedactRect] = []
}

struct GifOptions: Record {
  @Field var fps: Double = 10
  @Field var maxWidth: Double = 480
  @Field var maxSeconds: Double = 6
  @Field var startSec: Double = 0
}

struct ExportResult: Record {
  @Field var uri: String = ""
  @Field var durationSec: Double = 0
}

struct PdfPageInfo: Record {
  @Field var width: Double = 0
  @Field var height: Double = 0
}

struct PdfInfoResult: Record {
  @Field var pageCount: Int = 0
  /// Size in PDF points after the page's /Rotate is applied.
  @Field var pages: [PdfPageInfo] = []
}

struct RenderOptions: Record {
  /// Output folder (file URL or absolute path). Created if missing.
  @Field var dir: String = ""
  /// File stem; pages are written as "<stem>-<n>.png|jpg" (n is 1-based).
  @Field var stem: String = "sayfa"
  /// 0-based page indices. Empty means every page.
  @Field var pages: [Int] = []
  @Field var dpi: Double = 150
  /// png | jpg
  @Field var format: String = "png"
  @Field var quality: Double = 0.85
  /// Longest side cap in pixels.
  @Field var maxSide: Double = 4000
}

struct RenderedPage: Record {
  @Field var uri: String = ""
  @Field var index: Int = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
}

struct ImageConvertOptions: Record {
  /// heic | tiff | bmp
  @Field var format: String = "heic"
  @Field var quality: Double = 0.85
  /// Longest side cap in pixels; 0 keeps the original size.
  @Field var maxSide: Double = 0
}

public class MandalinMediaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MandalinMedia")

    AsyncFunction("probe") { (input: String) async throws -> ProbeResult in
      let asset = AVURLAsset(url: try MandalinMediaModule.url(input))
      let duration = try await asset.load(.duration).seconds
      var result = ProbeResult()
      result.durationSec = duration.isFinite ? duration : 0
      if let video = try await asset.loadTracks(withMediaType: .video).first {
        let size = try await video.load(.naturalSize)
        let transform = try await video.load(.preferredTransform)
        let oriented = size.applying(transform)
        result.hasVideo = true
        result.width = abs(Double(oriented.width))
        result.height = abs(Double(oriented.height))
      }
      let audioTracks = try await asset.loadTracks(withMediaType: .audio)
      result.hasAudio = !audioTracks.isEmpty
      return result
    }

    AsyncFunction("exportMedia") { (input: String, output: String, options: ExportOptions) async throws -> ExportResult in
      let asset = AVURLAsset(url: try MandalinMediaModule.url(input))
      let total = try await asset.load(.duration)
      var range: CMTimeRange? = nil
      if options.startSec >= 0 || options.endSec >= 0 {
        let start = max(0, options.startSec)
        let end = options.endSec >= 0 ? min(options.endSec, total.seconds) : total.seconds
        guard end > start else { throw MandalinMediaError.invalidRange }
        range = CMTimeRange(
          start: CMTime(seconds: start, preferredTimescale: 600),
          end: CMTime(seconds: end, preferredTimescale: 600)
        )
      }
      let speed = min(max(options.speed, 0.25), 4)
      let retime = abs(speed - 1) > 0.001
      let redact = options.redact
      if options.dropVideo && !redact.isEmpty { throw MandalinMediaError.noTrack }

      let composition = try await MandalinMediaModule.compose(
        [asset],
        range: range,
        keepVideo: !options.dropVideo,
        keepAudio: !options.dropAudio
      )
      var audioMix: AVAudioMix? = nil
      if retime {
        let length = composition.duration
        let target = CMTime(seconds: length.seconds / speed, preferredTimescale: 600)
        composition.scaleTimeRange(CMTimeRange(start: .zero, duration: length), toDuration: target)
        audioMix = MandalinMediaModule.pitchPreservingMix(composition)
      }
      var videoComposition: AVVideoComposition? = nil
      if !redact.isEmpty {
        videoComposition = MandalinMediaModule.redactedVideo(composition, rects: redact)
      }
      // Passthrough cannot apply speed or redaction, so those edits re-encode.
      let edited = retime || !redact.isEmpty
      let preset = edited && options.preset == "passthrough" ? "highest" : options.preset

      let outURL = try MandalinMediaModule.url(output)
      try await MandalinMediaModule.runExport(
        composition,
        preset: preset,
        fileType: options.fileType,
        to: outURL,
        videoComposition: videoComposition,
        audioMix: audioMix
      )
      return try await MandalinMediaModule.resultFor(outURL)
    }

    AsyncFunction("joinVideos") { (inputs: [String], output: String, preset: String) async throws -> ExportResult in
      guard inputs.count >= 2 else { throw MandalinMediaError.noTrack }
      let assets = try inputs.map { AVURLAsset(url: try MandalinMediaModule.url($0)) }
      let composition = try await MandalinMediaModule.compose(assets, range: nil, keepVideo: true, keepAudio: true)
      let outURL = try MandalinMediaModule.url(output)
      try await MandalinMediaModule.runExport(composition, preset: preset, fileType: "mp4", to: outURL)
      return try await MandalinMediaModule.resultFor(outURL)
    }

    AsyncFunction("makeGif") { (input: String, output: String, options: GifOptions) async throws -> ExportResult in
      let asset = AVURLAsset(url: try MandalinMediaModule.url(input))
      let total = try await asset.load(.duration).seconds
      guard total.isFinite, total > 0 else { throw MandalinMediaError.noTrack }
      let videoTracks = try await asset.loadTracks(withMediaType: .video)
      guard !videoTracks.isEmpty else { throw MandalinMediaError.noTrack }

      let start = min(max(0, options.startSec), max(0, total - 0.1))
      let fps = min(max(options.fps, 2), 12)
      let span = min(max(options.maxSeconds, 0.5), 8, total - start)
      // Hard cap: 8 s at 12 fps is 96 frames; keep memory bounded for portrait clips.
      let frameCount = min(96, max(1, Int((span * fps).rounded(.down))))
      let delay = 1.0 / fps

      let generator = AVAssetImageGenerator(asset: asset)
      // Honors the track's preferredTransform, so rotated (portrait, HEVC) clips come out upright.
      generator.appliesPreferredTrackTransform = true
      let tolerance = CMTime(seconds: delay / 2, preferredTimescale: 600)
      generator.requestedTimeToleranceBefore = tolerance
      generator.requestedTimeToleranceAfter = tolerance
      // maximumSize is a bounding box, so it limits portrait and landscape clips alike.
      let maxWidth = min(max(options.maxWidth, 120), 1080)
      generator.maximumSize = CGSize(width: maxWidth, height: maxWidth * 4)

      let outURL = try MandalinMediaModule.url(output)
      try? FileManager.default.removeItem(at: outURL)
      guard let destination = CGImageDestinationCreateWithURL(outURL as CFURL, "com.compuserve.gif" as CFString, frameCount, nil) else {
        throw MandalinMediaError.gifFailed
      }
      let fileProperties: [String: Any] = [
        kCGImagePropertyGIFDictionary as String: [kCGImagePropertyGIFLoopCount as String: 0],
      ]
      CGImageDestinationSetProperties(destination, fileProperties as CFDictionary)
      let frameProperties: [String: Any] = [
        kCGImagePropertyGIFDictionary as String: [kCGImagePropertyGIFDelayTime as String: delay],
      ]

      // Every index adds one frame. A frame that fails to decode repeats the last good one,
      // so one bad frame never aborts the file. The first frame searches a few nearby times.
      var last: CGImage? = nil
      for index in 0..<frameCount {
        let base = start + Double(index) * delay
        var image: CGImage? = nil
        let attempts: [Double] = index == 0 ? [0, 0.1, 0.25, 0.5, 1.0] : [0]
        for nudge in attempts where image == nil {
          let seconds = min(base + nudge, max(0, total - 0.05))
          image = try? await generator.image(at: CMTime(seconds: seconds, preferredTimescale: 600)).image
        }
        if let fresh = image { last = fresh }
        guard let frame = last else { throw MandalinMediaError.gifFailed }
        CGImageDestinationAddImage(destination, frame, frameProperties as CFDictionary)
      }
      guard CGImageDestinationFinalize(destination) else { throw MandalinMediaError.gifFailed }
      return try await MandalinMediaModule.resultFor(outURL)
    }

    AsyncFunction("pdfInfo") { (input: String) async throws -> PdfInfoResult in
      let doc = try MandalinMediaModule.pdf(input)
      var result = PdfInfoResult()
      result.pageCount = doc.pageCount
      var pages: [PdfPageInfo] = []
      for index in 0..<doc.pageCount {
        guard let page = doc.page(at: index) else { throw MandalinMediaError.pageOutOfRange }
        let size = MandalinMediaModule.pageSize(page)
        var info = PdfPageInfo()
        info.width = size.width
        info.height = size.height
        pages.append(info)
      }
      result.pages = pages
      return result
    }

    AsyncFunction("renderPdfPages") { (input: String, options: RenderOptions) async throws -> [RenderedPage] in
      let doc = try MandalinMediaModule.pdf(input)
      let dir = try MandalinMediaModule.url(options.dir)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let indices = options.pages.isEmpty ? Array(0..<doc.pageCount) : options.pages
      let isJpeg = options.format == "jpg"
      let ext = isJpeg ? "jpg" : "png"
      let type = isJpeg ? "public.jpeg" : "public.png"
      let dpi = min(max(options.dpi, 36), 400)
      var out: [RenderedPage] = []
      for index in indices {
        guard index >= 0, index < doc.pageCount, let page = doc.page(at: index) else {
          throw MandalinMediaError.pageOutOfRange
        }
        let target = dir.appendingPathComponent("\(options.stem)-\(index + 1).\(ext)")
        var rendered = RenderedPage()
        try autoreleasepool {
          guard let frame = MandalinMediaModule.renderPage(page, dpi: dpi, maxSide: options.maxSide) else {
            throw MandalinMediaError.renderFailed
          }
          try MandalinMediaModule.writeImageIO(frame.image, to: target, type: type, quality: options.quality, requireSupport: false)
          rendered.uri = target.absoluteString
          rendered.index = index
          rendered.width = frame.width
          rendered.height = frame.height
        }
        out.append(rendered)
      }
      return out
    }

    AsyncFunction("convertImage") { (input: String, output: String, options: ImageConvertOptions) async throws -> ExportResult in
      let source = try MandalinMediaModule.url(input)
      guard let imageSource = CGImageSourceCreateWithURL(source as CFURL, nil) else {
        throw MandalinMediaError.imageUnreadable
      }
      let props = CGImageSourceCopyPropertiesAtIndex(imageSource, 0, nil) as? [String: Any]
      let pixelWidth = (props?[kCGImagePropertyPixelWidth as String] as? NSNumber)?.intValue ?? 0
      let pixelHeight = (props?[kCGImagePropertyPixelHeight as String] as? NSNumber)?.intValue ?? 0
      let longest = max(pixelWidth, pixelHeight) > 0 ? max(pixelWidth, pixelHeight) : 4096
      let cap = options.maxSide > 0 ? min(Int(options.maxSide), longest) : longest
      // Thumbnail decoding with a transform applies EXIF orientation, so the output is upright.
      let decodeOptions: [String: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways as String: true,
        kCGImageSourceCreateThumbnailWithTransform as String: true,
        kCGImageSourceThumbnailMaxPixelSize as String: cap,
      ]
      guard let image = CGImageSourceCreateThumbnailAtIndex(imageSource, 0, decodeOptions as CFDictionary) else {
        throw MandalinMediaError.imageUnreadable
      }
      let target = try MandalinMediaModule.url(output)
      switch options.format {
      case "heic":
        try MandalinMediaModule.writeImageIO(image, to: target, type: "public.heic", quality: options.quality, requireSupport: true)
      case "tiff":
        try MandalinMediaModule.writeImageIO(image, to: target, type: "public.tiff", quality: options.quality, requireSupport: true)
      case "bmp":
        try MandalinMediaModule.writeBMP(image, to: target)
      default:
        throw MandalinMediaError.unsupportedImageType
      }
      return try await MandalinMediaModule.resultFor(target)
    }
  }

  // MARK: - Helpers

  static func url(_ value: String) throws -> URL {
    if let url = URL(string: value), url.isFileURL { return url }
    if value.hasPrefix("/") { return URL(fileURLWithPath: value) }
    throw MandalinMediaError.badPath
  }

  static func resultFor(_ url: URL) async throws -> ExportResult {
    var result = ExportResult()
    result.uri = url.absoluteString
    let duration = try await AVURLAsset(url: url).load(.duration).seconds
    result.durationSec = duration.isFinite ? duration : 0
    return result
  }

  /// Builds an editable composition with only the requested tracks, in order.
  static func compose(_ sources: [AVAsset], range: CMTimeRange?, keepVideo: Bool, keepAudio: Bool) async throws -> AVMutableComposition {
    let composition = AVMutableComposition()
    var videoTrack: AVMutableCompositionTrack?
    var audioTrack: AVMutableCompositionTrack?
    var cursor = CMTime.zero
    var inserted = false

    for asset in sources {
      let duration = try await asset.load(.duration)
      let window = range ?? CMTimeRange(start: .zero, duration: duration)

      if keepVideo, let source = try await asset.loadTracks(withMediaType: .video).first {
        if videoTrack == nil {
          let track = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)
          // Composition tracks do not inherit rotation; copy it so portrait clips stay upright.
          track?.preferredTransform = try await source.load(.preferredTransform)
          videoTrack = track
        }
        try videoTrack?.insertTimeRange(window, of: source, at: cursor)
        inserted = true
      }
      if keepAudio, let source = try await asset.loadTracks(withMediaType: .audio).first {
        if audioTrack == nil {
          audioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
        }
        try audioTrack?.insertTimeRange(window, of: source, at: cursor)
        inserted = true
      }
      cursor = cursor + window.duration
    }
    guard inserted else { throw MandalinMediaError.noTrack }
    return composition
  }

  /// Keeps the pitch of scaled audio tracks (speed changes must not sound like chipmunks).
  static func pitchPreservingMix(_ composition: AVMutableComposition) -> AVAudioMix? {
    let tracks = composition.tracks(withMediaType: .audio)
    guard !tracks.isEmpty else { return nil }
    let mix = AVMutableAudioMix()
    let params: [AVAudioMixInputParameters] = tracks.map { track in
      let item = AVMutableAudioMixInputParameters(track: track)
      item.audioTimePitchAlgorithm = AVAudioTimePitchAlgorithm.spectral
      return item
    }
    mix.inputParameters = params
    return mix
  }

  /// Blacks out or blurs each rectangle over the whole clip, using Core Image on every frame.
  static func redactedVideo(_ composition: AVMutableComposition, rects: [RedactRect]) -> AVVideoComposition {
    return AVMutableVideoComposition(asset: composition) { request in
      let source = request.sourceImage
      let extent = source.extent
      var output = source
      for rect in rects {
        let x = Double(extent.minX) + rect.x * Double(extent.width)
        let y = Double(extent.minY) + (1 - rect.y - rect.height) * Double(extent.height)
        let box = CGRect(
          x: x,
          y: y,
          width: rect.width * Double(extent.width),
          height: rect.height * Double(extent.height)
        ).intersection(extent)
        if box.isNull || box.isEmpty { continue }
        let patch: CIImage
        if rect.style == "blur" {
          patch = output.clampedToExtent().applyingGaussianBlur(sigma: 25).cropped(to: box)
        } else {
          patch = CIImage(color: CIColor.black).cropped(to: box)
        }
        output = patch.composited(over: output).cropped(to: extent)
      }
      request.finish(with: output, context: nil)
    }
  }

  static func presetName(_ key: String) throws -> String {
    switch key {
    case "passthrough": return AVAssetExportPresetPassthrough
    case "highest": return AVAssetExportPresetHighestQuality
    case "medium": return AVAssetExportPresetMediumQuality
    case "low": return AVAssetExportPresetLowQuality
    case "640": return AVAssetExportPreset640x480
    case "960": return AVAssetExportPreset960x540
    case "1280": return AVAssetExportPreset1280x720
    case "1920": return AVAssetExportPreset1920x1080
    case "m4a": return AVAssetExportPresetAppleM4A
    default: throw MandalinMediaError.unknownPreset(key)
    }
  }

  static func fileType(_ key: String) throws -> AVFileType {
    switch key {
    case "mp4": return .mp4
    case "mov": return .mov
    case "m4a": return .m4a
    default: throw MandalinMediaError.fileTypeUnsupported
    }
  }

  static func runExport(
    _ asset: AVAsset,
    preset: String,
    fileType key: String,
    to url: URL,
    videoComposition: AVVideoComposition? = nil,
    audioMix: AVAudioMix? = nil
  ) async throws {
    let name = try presetName(preset)
    let type = try fileType(key)
    guard let session = AVAssetExportSession(asset: asset, presetName: name) else {
      throw MandalinMediaError.presetUnavailable
    }
    guard session.supportedFileTypes.contains(type) else { throw MandalinMediaError.fileTypeUnsupported }
    try? FileManager.default.removeItem(at: url)
    session.outputURL = url
    session.outputFileType = type
    session.shouldOptimizeForNetworkUse = true
    if let composition = videoComposition { session.videoComposition = composition }
    if let mix = audioMix { session.audioMix = mix }

    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      session.exportAsynchronously {
        switch session.status {
        case .completed:
          continuation.resume()
        case .cancelled:
          continuation.resume(throwing: MandalinMediaError.exportFailed("İptal edildi"))
        default:
          let reason = session.error?.localizedDescription ?? "bilinmeyen hata"
          continuation.resume(throwing: MandalinMediaError.exportFailed(reason))
        }
      }
    }
  }

  // MARK: - PDF

  static func pdf(_ value: String) throws -> PDFDocument {
    guard let doc = PDFDocument(url: try url(value)) else { throw MandalinMediaError.pdfUnreadable }
    if doc.isLocked { _ = doc.unlock(withPassword: "") }
    guard !doc.isLocked else { throw MandalinMediaError.pdfLocked }
    return doc
  }

  /// Page size in points with /Rotate applied (90 and 270 swap width and height).
  static func pageSize(_ page: PDFPage) -> (width: Double, height: Double) {
    let box = page.bounds(for: .mediaBox)
    let rotation = page.rotation % 360
    if rotation == 90 || rotation == 270 {
      return (Double(box.height), Double(box.width))
    }
    return (Double(box.width), Double(box.height))
  }

  /// Draws one page on a white bitmap at the requested DPI. The longest side is capped.
  static func renderPage(_ page: PDFPage, dpi: Double, maxSide: Double) -> (image: CGImage, width: Double, height: Double)? {
    let size = pageSize(page)
    guard size.width > 0, size.height > 0 else { return nil }
    var scale = dpi / 72.0
    let longest = max(size.width, size.height) * scale
    if longest > maxSide && maxSide > 0 { scale *= maxSide / longest }
    let pixelWidth = max(1, Int((size.width * scale).rounded()))
    let pixelHeight = max(1, Int((size.height * scale).rounded()))
    guard let context = CGContext(
      data: nil,
      width: pixelWidth,
      height: pixelHeight,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
    ) else { return nil }
    context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: pixelWidth, height: pixelHeight))
    context.interpolationQuality = .high
    context.scaleBy(x: CGFloat(Double(pixelWidth) / size.width), y: CGFloat(Double(pixelHeight) / size.height))
    page.draw(with: .mediaBox, to: context)
    guard let image = context.makeImage() else { return nil }
    return (image, Double(pixelWidth), Double(pixelHeight))
  }

  // MARK: - Images

  static func ensureWritable(_ type: String) throws {
    let types = (CGImageDestinationCopyTypeIdentifiers() as? [String]) ?? []
    guard types.contains(type) else { throw MandalinMediaError.unsupportedImageType }
  }

  /// Writes through ImageIO. `requireSupport` checks the device first; render output always uses PNG/JPEG, which every iOS supports.
  static func writeImageIO(_ image: CGImage, to url: URL, type: String, quality: Double, requireSupport: Bool) throws {
    if requireSupport { try ensureWritable(type) }
    try? FileManager.default.removeItem(at: url)
    guard let destination = CGImageDestinationCreateWithURL(url as CFURL, type as CFString, 1, nil) else {
      throw MandalinMediaError.encodeFailed
    }
    let properties: [String: Any] = [kCGImageDestinationLossyCompressionQuality as String: min(max(quality, 0.1), 1.0)]
    CGImageDestinationAddImage(destination, image, properties as CFDictionary)
    guard CGImageDestinationFinalize(destination) else { throw MandalinMediaError.encodeFailed }
  }

  /// 24-bit uncompressed BMP, written by hand so it does not depend on ImageIO's BMP support.
  static func writeBMP(_ image: CGImage, to url: URL) throws {
    let width = image.width
    let height = image.height
    guard width > 0, height > 0 else { throw MandalinMediaError.encodeFailed }
    guard let context = CGContext(
      data: nil,
      width: width,
      height: height,
      bitsPerComponent: 8,
      bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
    ) else { throw MandalinMediaError.encodeFailed }
    context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let raw = context.data else { throw MandalinMediaError.encodeFailed }
    let pixels = raw.assumingMemoryBound(to: UInt8.self)
    let rowStride = context.bytesPerRow

    // Each row is padded to a multiple of 4 bytes.
    let rowBytes = (width * 3 + 3) & ~3
    let pixelBytes = rowBytes * height
    var out = Data(capacity: 54 + pixelBytes)
    func put16(_ value: Int) {
      out.append(UInt8(value & 0xff))
      out.append(UInt8((value >> 8) & 0xff))
    }
    func put32(_ value: Int) {
      for shift in [0, 8, 16, 24] { out.append(UInt8((value >> shift) & 0xff)) }
    }
    out.append(contentsOf: [0x42, 0x4D]) // "BM"
    put32(54 + pixelBytes)
    put32(0)
    put32(54)
    put32(40) // BITMAPINFOHEADER
    put32(width)
    put32(height) // positive: rows are stored bottom-up
    put16(1)
    put16(24)
    put32(0) // BI_RGB
    put32(pixelBytes)
    put32(2835)
    put32(2835)
    put32(0)
    put32(0)

    let padding = rowBytes - width * 3
    for y in stride(from: height - 1, through: 0, by: -1) {
      let row = pixels + y * rowStride
      for x in 0..<width {
        let pixel = row + x * 4
        // Memory order is R, G, B, X (big-endian 32-bit); BMP wants B, G, R.
        out.append(pixel[2])
        out.append(pixel[1])
        out.append(pixel[0])
      }
      for _ in 0..<padding { out.append(0) }
    }
    try out.write(to: url)
  }
}
