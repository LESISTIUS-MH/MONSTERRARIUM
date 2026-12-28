# The Minimise and Maximise/Restore buttons of the tank: a page cannot do that to its own window, so it puts "Tank: minimise" or "Tank: full" in its title for a moment and this does it.
# Started by live_show.ps1, ends by itself when the tank window closes.
param([long]$Window)
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Threading; using System.Runtime.InteropServices;
public static class TankWindow {
  [DllImport("user32")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder t, int n);
  [DllImport("user32")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  public static void Run(IntPtr w) {
    string last = "";
    while (IsWindow(w)) {
      StringBuilder b = new StringBuilder(80); GetWindowText(w, b, 80); string t = b.ToString();
      if (t != last) {
        if (t == "Tank: minimise") ShowWindow(w, 6);
        if (t == "Tank: full" && GetForegroundWindow() == w) { keybd_event(0x7A, 0, 0, UIntPtr.Zero); keybd_event(0x7A, 0, 2, UIntPtr.Zero); }   // F11, Chrome's own full screen key
        last = t;
      }
      Thread.Sleep(100);
    }
  }
}
'@
[TankWindow]::Run([IntPtr]$Window)
