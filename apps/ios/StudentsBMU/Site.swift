import Foundation

enum Site {
    static let home = URL(string: "https://bhrmv13.github.io/students-/index.html")!

    static func contains(_ url: URL) -> Bool {
        url.scheme == "https" && url.host == home.host && url.path.hasPrefix("/students-/")
    }

    /// Runs in every page before its own scripts. `in-app` hides what has no use here, such as "Get the app".
    /// The page reaches the bottom edge of the screen, and keeps its content above the Home bar.
    /// On a narrow screen the page's own bar at the bottom does that (.botbar in look.css).
    /// It says what it has at its top, so that the strip behind the clock matches: the colour of its header, or
    /// "sign-in" where the page is see-through and the app paints the blue behind it, edge to edge.
    static let pageScript = """
    document.documentElement.classList.add('in-app');
    (function(){
      const style=document.createElement('style');
      style.textContent='html:has(.login-screen),body:has(.login-screen),.login-screen{background:transparent!important}'+
        '@media (min-width:769px){.main-area{padding-bottom:env(safe-area-inset-bottom)!important}}';
      document.documentElement.appendChild(style);
      let last='';
      function tell(){
        const bar=document.querySelector('.hdr');
        const top=bar?getComputedStyle(bar).backgroundColor:document.querySelector('.login-screen')?'sign-in':'';
        if(!top||top===last) return;
        last=top;
        window.webkit.messageHandlers.pageTop.postMessage(top);
      }
      document.addEventListener('DOMContentLoaded',function(){
        const view=document.querySelector('meta[name=viewport]');
        if(view&&!/viewport-fit/.test(view.content)) view.content+=', viewport-fit=cover';
        tell();
      });
      window.addEventListener('load',tell);
      new MutationObserver(function(){ requestAnimationFrame(tell); setTimeout(tell,400); })
        .observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    })();
    """
}
