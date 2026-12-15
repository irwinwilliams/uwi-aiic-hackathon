# Farm Flood Report

A browser-based Grow TT prototype for preparing a County Caroni crop-loss packet.

## Run locally

From this directory in the GitHub clone, run `python3 -m http.server 8641 --bind 127.0.0.1 --directory public` and open `http://127.0.0.1:8641/`. Use HTTPS or localhost for permission-based media capture and location.

Choose **Try the Caroni example** to load the synthetic bodi and ochro case. Play the sample voice note or video, edit crop rows or use the missing-field prompts, and open **Print preview** to print or save a PDF. **Start a new report** opens a blank draft. The app can record media or open a compatible local file, use phone coordinates with confirmation, and include selected photos or video frames in the packet.

## Data and limitations

- On-device transcription uses the quantized Whisper Tiny English model via Transformers.js. The first run downloads the model. Transcription availability depends on the browser and media codec. The text editor supports manual entry and corrections.
- The demo extraction maps bodi and ochro mentions, explicit area and units, and supported growth-stage phrases to editable suggestions. The form also supports manually entering other crops.
- The rainfall lookup sends the confirmed point and event dates to [Open-Meteo](https://open-meteo.com/). The result is a model estimate near the farm. The example’s Piarco reading is synthetic. The weather panel also links to official Trinidad and Tobago Meteorological Service advisories.
- The optional **Load 10 Dec quotes** button uses a dated snapshot of the Bodi Bean and Ochro modal prices in [NAMDEVCO’s 10 December 2026 Macoya market report](https://dal2rygekk7fq.cloudfront.net/www.namdevco.com/uploads/NorrisDeonarineNorthernWholesaleMarket20261209and20261210reportgroupdaily.1796907434.pdf). The opening sample uses synthetic price figures. The manual entry form accepts other dated quotes and source links.
- Draft fields are stored in this browser. ID numbers, recordings and packet images stay in the open tab. Keep a copy of the recording and print any packet you need before closing the tab.
- The packet is a draft mapped to the [Ministry’s crop claim form](https://agriculture.gov.tt/wp-content/uploads/2020/10/Disaster-Assessment-Claim-form-Crops.pdf). It leaves receipt, verification and valuation to the county office.
- The flood photograph and narrated sample are synthetic demo media. They depict an illustrative case.
