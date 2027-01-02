using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace StudentsBMU;

/// <summary>Shows the live site, so changes to the site reach the app without a new install.</summary>
sealed class PortalWindow : Form
{
    const string Home = "https://bhrmv13.github.io/students-/index.html";
    static readonly Color Navy = Color.FromArgb(24, 36, 79);

    /* `in-app` hides what has no use here, such as "Get the app". The page may not exist yet when this runs. */
    const string PageScript = @"(function(){
      function mark(){ if(!document.documentElement) return false; document.documentElement.classList.add('in-app'); return true; }
      if(!mark()) new MutationObserver(function(r,o){ if(mark()) o.disconnect(); }).observe(document,{childList:true});
    })();";

    readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Navy };
    readonly Panel offline = new() { Dock = DockStyle.Fill, BackColor = Color.White, Visible = false };

    public PortalWindow()
    {
        Text = "Students' BMU";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Navy;
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(420, 560);
        var screen = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(screen.Width, screen.Width * 4 / 5 + 100), screen.Height * 9 / 10);
        FillOffline();
        Controls.Add(offline);
        Controls.Add(web);
        Load += async (_, _) =>
        {
            try { await Start(); }
            catch (WebView2RuntimeNotFoundException) { AskForRuntime(); }
            catch (Exception e) { MessageBox.Show(this, e.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error); Close(); }
        };
    }

    async System.Threading.Tasks.Task Start()
    {
        var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "StudentsBMU");
        await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, folder));
        var page = web.CoreWebView2;
        page.Settings.AreDevToolsEnabled = false;
        page.Settings.IsStatusBarEnabled = false;
        await page.AddScriptToExecuteOnDocumentCreatedAsync(PageScript);
        page.NavigationStarting += (_, e) =>
        {
            if (IsPortal(e.Uri)) return;
            e.Cancel = true;
            OpenOutside(e.Uri);
        };
        page.NewWindowRequested += (_, e) => { e.Handled = true; OpenOutside(e.Uri); };
        page.NavigationCompleted += (_, e) =>
        {
            if (e.IsSuccess) offline.Visible = false;
            else if (IsConnectionProblem(e.WebErrorStatus)) offline.Visible = true;
        };
        page.ProcessFailed += (_, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) page.Reload();
        };
        page.Navigate(Home);
    }

    static bool IsPortal(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var u) &&
        (u.Scheme is "blob" or "about" ||
         u.Scheme == Uri.UriSchemeHttps && u.Host == "bhrmv13.github.io" && u.AbsolutePath.StartsWith("/students-/", StringComparison.Ordinal));

    /// <summary>Other sites, mail and phone links open in the programs made for them. Nothing else may start one.</summary>
    static void OpenOutside(string address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var u) || u.Scheme is not ("https" or "http" or "mailto" or "tel")) return;
        try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception) { /* nothing on this computer opens such a link */ }
    }

    static bool IsConnectionProblem(CoreWebView2WebErrorStatus s) => s is
        CoreWebView2WebErrorStatus.HostNameNotResolved or CoreWebView2WebErrorStatus.Disconnected or
        CoreWebView2WebErrorStatus.CannotConnect or CoreWebView2WebErrorStatus.ServerUnreachable or
        CoreWebView2WebErrorStatus.Timeout or CoreWebView2WebErrorStatus.ConnectionAborted or
        CoreWebView2WebErrorStatus.ConnectionReset;

    void FillOffline()
    {
        var text = new Label
        {
            Text = "No connection\r\n\r\nCheck your internet and try again.", AutoSize = true, Anchor = AnchorStyles.None,
            TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 12),
        };
        var again = new Button
        {
            Text = "Try again", AutoSize = true, Anchor = AnchorStyles.None, Padding = new Padding(12, 4, 12, 4),
            Font = new Font("Segoe UI", 10),
        };
        again.Click += (_, _) => web.CoreWebView2.Navigate(Home);
        var box = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 4 };
        box.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        box.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        box.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        box.RowStyles.Add(new RowStyle(SizeType.Percent, 50));
        box.Controls.Add(text, 0, 1);
        box.Controls.Add(again, 0, 2);
        offline.Controls.Add(box);
    }

    void AskForRuntime()
    {
        var yes = MessageBox.Show(this, "The app needs Microsoft Edge WebView2, a free part of Windows that is missing here. " +
            "Open Microsoft's download page?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
        if (yes == DialogResult.Yes) OpenOutside("https://developer.microsoft.com/microsoft-edge/webview2/");
        Close();
    }
}
