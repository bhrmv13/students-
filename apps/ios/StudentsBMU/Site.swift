import Foundation

enum Site {
    static let home = URL(string: "https://bhrmv13.github.io/students-/index.html")!

    static func contains(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == home.host && url.path.hasPrefix("/students-/")
    }

    /// Runs in every page before its own scripts. `in-app` hides what has no use here, such as "Get the app".
    /// The colour is what the page has at its top, so that the strip behind the clock matches it.
    static let pageScript = """
    document.documentElement.classList.add('in-app');
    (function(){
      let last='';
      function tell(){
        const bar=document.querySelector('.hdr'), page=document.querySelector('.login-screen');
        const colour=bar?getComputedStyle(bar).backgroundColor:page?'rgb(7, 26, 51)':'';
        if(!colour||colour===last) return;
        last=colour;
        window.webkit.messageHandlers.topColour.postMessage(colour);
      }
      document.addEventListener('DOMContentLoaded',tell);
      window.addEventListener('load',tell);
      new MutationObserver(function(){ requestAnimationFrame(tell); setTimeout(tell,400); })
        .observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    })();
    """
}
