import AppKit

// Match the source app's macOS icon silhouette and optical margins.
func loadImage(_ path: String) -> CGImage {
    guard let source = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil),
          let cgImage = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        fputs("Failed to load image: \(path)\n", stderr)
        exit(1)
    }
    return cgImage
}

guard CommandLine.arguments.count >= 4 else {
    fputs("Usage: app-icon.swift <mask-icns> <portrait-image> <output-png> [inset]\n", stderr)
    exit(2)
}

let mask = loadImage(CommandLine.arguments[1])
let portrait = loadImage(CommandLine.arguments[2])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[3])
let inset = CommandLine.arguments.count >= 5 ? (Double(CommandLine.arguments[4]) ?? 90.0) : 90.0

let canvas = CGRect(x: 0, y: 0, width: 1024, height: 1024)
guard let context = CGContext(
    data: nil,
    width: 1024,
    height: 1024,
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    fputs("Failed to allocate graphics context\n", stderr)
    exit(1)
}

context.interpolationQuality = .high
context.draw(mask, in: canvas)
context.setBlendMode(.sourceIn)

let frame = canvas.insetBy(dx: CGFloat(inset), dy: CGFloat(inset))
let scale = max(frame.width / CGFloat(portrait.width), frame.height / CGFloat(portrait.height))
let width = CGFloat(portrait.width) * scale
let height = CGFloat(portrait.height) * scale
context.draw(
    portrait,
    in: CGRect(
        x: canvas.midX - width / 2,
        y: canvas.midY - height / 2,
        width: width,
        height: height
    )
)

guard let rendered = context.makeImage(),
      let data = NSBitmapImageRep(cgImage: rendered).representation(using: .png, properties: [:]) else {
    fputs("Failed to encode output PNG\n", stderr)
    exit(1)
}

try data.write(to: outputURL)
