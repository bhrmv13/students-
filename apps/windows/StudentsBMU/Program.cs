using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace StudentsBMU;

static class Program
{
    [STAThread]
    static void Main()
    {
        using var only = new Mutex(true, "StudentsBMU.app", out bool first);
        if (!first) { ShowOpenWindow(); return; }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new PortalWindow());
    }

    /// <summary>Opening the app twice brings the open window forward instead.</summary>
    static void ShowOpenWindow()
    {
        using var me = Process.GetCurrentProcess();
        foreach (var other in Process.GetProcessesByName(me.ProcessName))
        {
            if (other.Id == me.Id || other.SessionId != me.SessionId || other.MainWindowHandle == IntPtr.Zero) continue;
            if (IsIconic(other.MainWindowHandle)) ShowWindow(other.MainWindowHandle, 9 /* restore */);
            SetForegroundWindow(other.MainWindowHandle);
        }
    }

    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
}
