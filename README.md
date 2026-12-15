# UWI AIIC Hackathon

Five prototypes and two interactive previews from the Grow TT, Include TT, and Resilience TT hackathon tracks.

[Open the six static demos on GitHub Pages](https://irwinwilliams.github.io/uwi-aiic-hackathon/).

## Get started

Use Git, Python 3.10 or later, and a current browser.

```sh
git clone https://github.com/irwinwilliams/uwi-aiic-hackathon.git
cd uwi-aiic-hackathon
```

Run the commands below from the repository root. Python serves the static files and runs the Equipment Finder backend with its standard library.

## Browser prototypes

The original Sites demos in the table require ChatGPT sign-in and access to the Site. To run a prototype locally, serve its `public/` directory. For example, run Backyard Grow Plan with this command and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory backyard-grow-plan/public
```

Replace `backyard-grow-plan/public` with the directory in the table to run another prototype. Press `Ctrl+C` to stop the server before switching, or use a different port to run several at once.

| Original Sites demo | Directory to serve | What to try |
| --- | --- | --- |
| [**Backyard Grow Plan**](https://backyard-grow-plan-tt.igovtt-softw-6277.chatgpt.site) · Grow TT | `backyard-grow-plan/public` | Change the sample plot measurements, rotate the 3D view, and choose a trellis edge for climbing bodi. **Measure with two photos** estimates the plot and slope from marked photos and a measured reference board. |
| [**Farm Flood Report**](https://county-caroni-farm-flood-report.igovtt-softw-6277.chatgpt.site) · Grow TT | `farm-flood-report/public` | Choose **Try the Caroni example**, review the sample crop losses and evidence, then open **Preview packet** to prepare a printable draft for county office review. [Prototype details](farm-flood-report/README.md) |
| [**Will My Tank Last?**](https://will-my-tank-last-tt.igovtt-softw-6277.chatgpt.site) · Grow TT | `will-my-tank-last/public` | Confirm the sample tomato bed and see when the tank runs short over seven days. Compare rain and dry scenarios, then download the simulated WASA report as a CSV. |
| [**The River Turns (Leatherback Watch)**](https://leatherback-watch-river-turns.igovtt-softw-6277.chatgpt.site) · Resilience TT | `leatherback-watch/public` | Lead a Grande Rivière beach patrol through four turns as the river rises. Pick two actions per turn to protect nesting turtles, manage visitor safety, and brief responders. Try both historical scenarios and review each debrief. |

The sample workflows run locally. Live weather and rainfall lookups use Open-Meteo. Farm Flood Report’s transcription and Will My Tank Last?’s photo AI download models on first use. Recording and location features depend on browser permissions.

The source in `public/` runs directly in the browser. Sites uses `dist/` for deployment, so this repository ignores that directory.

## Assistive Equipment Finder

This Include TT prototype lets a family describe a school computer task, find relevant equipment, and request a trial. The provider checks stock, offers an alternative if needed, and confirms the booking.

```sh
python3 equipment-finder/app.py --port 8001
```

Open [http://127.0.0.1:8001/](http://127.0.0.1:8001/) and search for **My child wants to type with one hand**. Request a trial for the keyboard with keyguard. Open **Provider desk** in a second tab, enter the access key printed in the terminal, and try offering the compact keyboard as an alternative. The app creates a local SQLite database on first run. [Full walkthrough](equipment-finder/README.md)

## Interactive previews

Both Include TT previews run from the same static server. Use port `8000` after stopping any prototype already using it.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory previews
```

| Preview | What to try | Open |
| --- | --- | --- |
| **School-to-clinic referral** | Follow a fictional referral from school approval to a completed clinic visit. Try **Receipt goes missing** to rehearse the retry and see what the parent is told at each step. | [School-to-clinic preview](http://127.0.0.1:8000/school-to-clinic.html) |
| **Assistive equipment** | Search a sample catalogue, simulate a provider finding the keyguard on loan, and confirm a trial for the compact keyboard. | [Assistive equipment preview](http://127.0.0.1:8000/assistive-equipment.html) |
