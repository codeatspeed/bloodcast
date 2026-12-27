// Presses keys in one of the terminal apps under test, and in nothing else. For scripts/test-terminals.py on a Mac.
// macOS must allow it under Privacy & Security, Accessibility. GitHub's machines do.
//   mac-keys <result file> <pid> <action>...
// 0x1 and 0x2 say that it is the left ctrl or shift key, as a real keyboard does. iTerm2 needs it.
// Actions: type:TEXT, key:return, key:space, ctrl:c, wait:MS, front, quit
import AppKit
import ApplicationServices

let allowed = ["com.apple.Terminal", "com.googlecode.iterm2", "net.kovidgoyal.kitty", "com.mitchellh.ghostty", "com.microsoft.VSCode",
    "org.alacritty", "com.github.wez.wezterm"]
let args = Array(CommandLine.arguments.dropFirst())
func finish(_ s: String) -> Never { try? s.write(toFile: args[0], atomically: true, encoding: .utf8); exit(s == "ok" ? 0 : 1) }
guard args.count >= 2 else { exit(2) }
guard AXIsProcessTrusted() else { finish("not allowed yet") }
guard let pid = pid_t(args[1]), let app = NSRunningApplication(processIdentifier: pid), allowed.contains(app.bundleIdentifier ?? "") else {
    finish("\(args[1]) is not a terminal under test: \(pid_t(args[1]).flatMap { NSRunningApplication(processIdentifier: $0) }?.bundleIdentifier ?? "not an app")")
}

// The US layout: key code, and whether shift is held.
var map: [Character: (CGKeyCode, Bool)] = [:]
for (chars, shifted, codes) in [
    ("asdfghjkl;'", "ASDFGHJKL:\"", [0, 1, 2, 3, 5, 4, 38, 40, 37, 41, 39]), ("zxcvbnm,./", "ZXCVBNM<>?", [6, 7, 8, 9, 11, 45, 46, 43, 47, 44]),
    ("qwertyuiop[]\\", "QWERTYUIOP{}|", [12, 13, 14, 15, 17, 16, 32, 34, 31, 35, 33, 30, 42]), ("1234567890-=", "!@#$%^&*()_+", [18, 19, 20, 21, 23, 22, 26, 28, 25, 29, 27, 24]), (" ", " ", [49]),
] as [(String, String, [Int])] {
    for (i, c) in chars.enumerated() { map[c] = (CGKeyCode(codes[i]), false) }
    for (i, c) in shifted.enumerated() where map[c] == nil { map[c] = (CGKeyCode(codes[i]), true) }
}
let source = CGEventSource(stateID: .privateState)
func press(_ code: CGKeyCode, _ flags: CGEventFlags = []) {
    for down in [true, false] {
        let e = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)!
        e.flags = flags
        e.postToPid(pid)
        usleep(12_000)
    }
}
for a in args.dropFirst(2) {
    if app.isTerminated { finish("the app is gone") }
    if a.hasPrefix("type:") {
        for c in a.dropFirst(5) {
            guard let (code, shift) = map[c] else { finish("no key for \(c)") }
            press(code, shift ? CGEventFlags(rawValue: CGEventFlags.maskShift.rawValue | 0x2) : [])
        }
    } else if a == "key:return" { press(36) } else if a == "key:space" { press(49) }
    else if a.hasPrefix("ctrl:"), let c = a.last, let (code, _) = map[c] { press(code, CGEventFlags(rawValue: CGEventFlags.maskControl.rawValue | 0x1)) }
    else if a.hasPrefix("wait:"), let ms = UInt32(a.dropFirst(5)) { usleep(ms * 1000) }
    else if a == "front" { app.activate(options: []); usleep(400_000) }
    else if a == "quit" { app.terminate() }
    else { finish("unknown action \(a)") }
}
finish("ok")
