// STREAM C (frontend) owns src/**. This is a placeholder list so the app runs.
import { loadArtists, loadEvents } from "./data.ts";
import "./style.css";

const app = document.querySelector<HTMLDivElement>("#app")!;
const [{ events, generatedAt }, { artists }] = await Promise.all([loadEvents("miami"), loadArtists()]);

app.innerHTML = `
  <h1>Miami Live</h1>
  <p class="meta">${events.length} shows · updated ${new Date(generatedAt).toLocaleString()}</p>
  <ul>
    ${events
      .map((e) => {
        const a = artists[e.artistId];
        return `<li><strong>${e.artist}</strong> · ${e.venue} · ${e.date}${e.time ? " " + e.time : ""}
          ${a?.video?.embedUrl ? `<a href="${a.video.url}" target="_blank" rel="noopener">▶ video</a>` : ""}
          <a href="${e.sourceUrl}" target="_blank" rel="noopener">source</a></li>`;
      })
      .join("")}
  </ul>`;
