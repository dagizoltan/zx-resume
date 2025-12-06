
export const reloadScript = `
(function() {
    let es = new EventSource("/_dev/reload");
    es.onopen = () => { console.log("[Dev] Connected to Live Reload"); };
    es.onerror = () => {
        console.log("[Dev] Disconnected. Polling for restart...");
        es.close();
        poll();
    };

    function poll() {
        setTimeout(() => {
            fetch("/_dev/ping").then(() => {
                window.location.reload();
            }).catch(() => poll());
        }, 500);
    }
})();
`;
