# Flood Tracker

Standalone, location-agnostic flood-risk dashboard powered by the US National Weather Service. Single HTML file, no build step, no backend.

## Live demo

Open `index.html` directly in any browser — it talks to `api.weather.gov` from the client.

Default location: North Bergen, NJ (Hudson Avenue corridor).

## Configure via URL params

```
index.html?lat=40.7945&lon=-74.0247&label=North%20Bergen%2C%20NJ&threshold=0.8&watch=0.5
```

| Param       | Default      | Meaning                                  |
|-------------|--------------|------------------------------------------|
| `lat`       | `40.7945`    | Latitude (decimal degrees)               |
| `lon`       | `-74.0247`   | Longitude (decimal degrees, negative W)  |
| `label`     | North Bergen | Display name                             |
| `threshold` | `0.8`        | Flood-risk rate (in/hr)                  |
| `watch`     | `0.5`        | Watch-level rate (in/hr)                 |

The "Configure" panel at the bottom lets users build their own share link.

## Embed in another site

```html
<iframe src="https://your-host/flood-tracker/?lat=40.7945&lon=-74.0247&label=Your%20Town&threshold=0.8"
        style="width:100%; height:780px; border:0; border-radius:14px;"
        title="Flood Tracker"></iframe>
```

## How it works

1. On load, `?lat,lon` is sent to `api.weather.gov/points/{lat},{lon}` to resolve the NWS gridpoint.
2. Hourly QPF (quantitative precipitation forecast) is pulled from `gridpoints/{office}/{x},{y}` and converted from mm/period to in/hr.
3. The next 48h is bucketed and classified:
   - `safe` — below watch threshold
   - `watch` — between watch and flood thresholds
   - `warn` — at/above flood threshold
   - `critical` — ≥ ~1.875× flood threshold
4. Auto-refreshes every 15 min and on tab focus.

## Calibrating the threshold for your area

The default `0.8 in/hr` was empirically validated for the Hudson Avenue corridor in North Bergen against 7 documented basement-flooding events between 2020–2025. **Your local threshold will differ** based on:

- Sewer system capacity (separate vs combined)
- Topography (low spot vs ridge)
- Surface permeability
- Tide stage (for coastal locations — Hudson backflow doubles risk)

To calibrate: collect a list of past flood dates, look up peak hourly precip on those days at the closest NWS station, and pick the lowest peak rate that flooded.

## Roadmap

- [ ] NOAA tide overlay (CO-OPS API) for coastal locations
- [ ] Historical match: "last time forecast looked like this, X happened"
- [ ] Email subscribe (Formspree/Netlify Forms, no backend)
- [ ] Radar embed (RainViewer)
- [ ] User-submitted flood reports pin map
- [ ] PWA install support

## License

MIT — fork it, embed it, fix it.
