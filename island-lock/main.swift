// IslandLock: a small native helper that draws a pill over the macOS lock screen.
// Experimental: it uses undocumented window-server calls (SkyLight) to put one window in a top-level space.
import AppKit
import QuartzCore

let logPath = NSHomeDirectory() + "/.island-lock.log"
func L(_ s: String) {
    let line = "\(Date()) \(s)\n"
    if let h = FileHandle(forWritingAtPath: logPath) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); h.closeFile() }
    else { try? line.write(toFile: logPath, atomically: true, encoding: .utf8) }
}

// ---- private window-server functions, looked up at run time so a missing one can't crash us
let sky = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
func sym<T>(_ names: [String], _ t: T.Type) -> T? {
    for n in names { if let p = dlsym(sky, n) { L("found \(n)"); return unsafeBitCast(p, to: t) } }
    L("missing \(names)"); return nil
}
typealias FConn = @convention(c) () -> Int32
typealias FCreate = @convention(c) (Int32, Int32, CFDictionary?) -> Int
typealias FLevel = @convention(c) (Int32, Int, Int32) -> Int32
typealias FShow = @convention(c) (Int32, CFArray) -> Void
typealias FAdd = @convention(c) (Int32, CFArray, CFArray) -> Void
let fConn = sym(["SLSMainConnectionID", "CGSMainConnectionID"], FConn.self)
let fCreate = sym(["SLSSpaceCreate", "CGSSpaceCreate"], FCreate.self)
let fLevel = sym(["SLSSpaceSetAbsoluteLevel", "CGSSpaceSetAbsoluteLevel"], FLevel.self)
let fShow = sym(["SLSShowSpaces", "CGSShowSpaces"], FShow.self)
let fAdd = sym(["SLSAddWindowsToSpaces", "CGSAddWindowsToSpaces"], FAdd.self)

var topSpace: Int? = nil
func putWindowInTopSpace(_ w: NSWindow) {
    guard let conn = fConn, let create = fCreate, let level = fLevel, let show = fShow, let add = fAdd else { L("private API unavailable"); return }
    let cid = conn()
    if topSpace == nil {
        let sp = create(cid, 1, nil)
        let r = level(cid, sp, 2147483647)
        show(cid, [NSNumber(value: sp)] as CFArray)
        topSpace = sp
        L("space \(sp) level result \(r)")
    }
    add(cid, [NSNumber(value: w.windowNumber)] as CFArray, [NSNumber(value: topSpace!)] as CFArray)
    L("window \(w.windowNumber) added to space \(topSpace!)")
}

// ---- the pill
let W: CGFloat = 230, H: CGFloat = 40
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: W, height: H), styleMask: .borderless, backing: .buffered, defer: false)
win.isOpaque = false; win.backgroundColor = .clear; win.hasShadow = true
win.level = NSWindow.Level(rawValue: Int(CGShieldingWindowLevel()) + 2)
win.ignoresMouseEvents = true; win.isReleasedWhenClosed = false
win.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]

let root = NSView(frame: NSRect(x: 0, y: 0, width: W, height: H)); root.wantsLayer = true
root.layer?.backgroundColor = NSColor.black.cgColor; root.layer?.cornerRadius = H / 2
root.layer?.borderWidth = 1; root.layer?.borderColor = NSColor(white: 1, alpha: 0.08).cgColor
let icon = NSImageView(frame: NSRect(x: 16, y: 10, width: 20, height: 20)); icon.contentTintColor = .white
let label = NSTextField(labelWithString: "Locked"); label.font = .systemFont(ofSize: 14, weight: .semibold)
label.textColor = .white; label.alignment = .center; label.frame = NSRect(x: 40, y: 9, width: W - 56, height: 22)
root.addSubview(icon); root.addSubview(label); win.contentView = root

func sym(_ name: String) -> NSImage? {
    NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(.init(pointSize: 16, weight: .semibold))
}
func place() {
    let s = NSScreen.screens.first ?? NSScreen.main
    guard let f = s?.frame else { return }
    win.setFrameOrigin(NSPoint(x: f.midX - W / 2, y: f.maxY - H - 6))
}
func setState(_ name: String, _ text: String, _ color: NSColor) {
    icon.image = sym(name); icon.contentTintColor = color; label.stringValue = text; label.textColor = color == .white ? .white : color
}
var hideTimer: Timer?
func showLocked() {
    hideTimer?.invalidate(); setState("lock.fill", "Locked", .white); place()
    win.alphaValue = 0; win.orderFrontRegardless(); putWindowInTopSpace(win)
    NSAnimationContext.runAnimationGroup { $0.duration = 0.35; win.animator().alphaValue = 1 }
    L("showLocked")
}
func shake() {
    setState("lock.fill", "Wrong password", NSColor(red: 1, green: 0.27, blue: 0.23, alpha: 1))
    let a = CAKeyframeAnimation(keyPath: "transform.translation.x")
    a.values = [0, -9, 9, -7, 7, -4, 4, 0]; a.duration = 0.5
    root.layer?.add(a, forKey: "shake"); L("shake")
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.6) { if lockedNow { setState("lock.fill", "Locked", .white) } }
}
func showUnlocked() {
    let g = NSColor(red: 0.2, green: 0.78, blue: 0.35, alpha: 1)
    setState("lock.open.fill", "Unlocked", g)
    root.layer?.add({ let b = CASpringAnimation(keyPath: "transform.scale"); b.fromValue = 0.9; b.toValue = 1; b.damping = 8; b.duration = b.settlingDuration; return b }(), forKey: "pop")
    hideTimer?.invalidate()
    hideTimer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: false) { _ in
        NSAnimationContext.runAnimationGroup({ $0.duration = 0.4; win.animator().alphaValue = 0 }, completionHandler: { if !lockedNow { win.orderOut(nil) } })
    }
    L("showUnlocked")
}

// ---- wrong-password watcher: runs only while the screen is locked
var lockedNow = false
var logProc: Process?
func startWatch() {
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/log")
    p.arguments = ["stream", "--style", "compact", "--predicate", "process == \"opendirectoryd\" AND eventMessage CONTAINS \"Authentication failed for\""]
    let pipe = Pipe(); p.standardOutput = pipe; p.standardError = FileHandle.nullDevice
    pipe.fileHandleForReading.readabilityHandler = { h in
        let d = h.availableData; guard !d.isEmpty, let s = String(data: d, encoding: .utf8) else { return }
        let n = s.components(separatedBy: "\n").filter { $0.contains("Authentication failed for") }.count
        if n > 0 { DispatchQueue.main.async { for _ in 0..<1 { shake() } } }
    }
    do { try p.run(); logProc = p; L("watch started") } catch { L("watch failed \(error)") }
}
func stopWatch() { logProc?.terminate(); logProc = nil }

let dnc = DistributedNotificationCenter.default()
dnc.addObserver(forName: NSNotification.Name("com.apple.screenIsLocked"), object: nil, queue: .main) { _ in lockedNow = true; showLocked(); startWatch() }
dnc.addObserver(forName: NSNotification.Name("com.apple.screenIsUnlocked"), object: nil, queue: .main) { _ in lockedNow = false; stopWatch(); showUnlocked() }

NSApplication.shared.setActivationPolicy(.accessory)
L("started pid \(getpid()) screens \(NSScreen.screens.count)")
if CommandLine.arguments.contains("--demo") {      // on-desktop preview: lock -> wrong password -> unlock
    lockedNow = true; showLocked()
    DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { shake() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 5.0) { lockedNow = false; showUnlocked() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 9.0) { exit(0) }
}
NSApplication.shared.run()
