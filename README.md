# UWI AIIC Hackathon

Five prototypes and two interactive previews from the Grow TT, Include TT, and Resilience TT hackathon tracks.

## Get started

Use Git, Python 3.10 or later, and a current browser. Clone the private repository using a GitHub account with access.

```sh
git clone https://github.com/irwinwilliams/uwi-aiic-hackathon.git
cd uwi-aiic-hackathon
```

Run the commands below from the repository root. Python serves the static files and runs the Equipment Finder backend with its standard library.

## Browser prototypes

Start a local server with the directory for the prototype you want to try. For example, run Backyard Grow Plan with this command and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory backyard-grow-plan/dist
```

Replace `backyard-grow-plan/dist` with the directory in the table to run another prototype. Press `Ctrl+C` to stop the server before switching, or use a different port to run several at once.

| Prototype | Directory to serve | What to try |
| --- | --- | --- |
| **Backyard Grow Plan** · Grow TT | `backyard-grow-plan/dist` | Change the sample plot measurements, rotate the 3D view, and choose a trellis edge for climbing bodi. **Measure with two photos** estimates the plot and slope from marked photos and a measured reference board. |
| **Farm Flood Report** · Grow TT | `farm-flood-report/dist` | Choose **Try the Caroni example**, review the sample crop losses and evidence, then open **Preview packet** to prepare a printable draft for county office review. [Prototype details](farm-flood-report/README.md) |
| **Will My Tank Last?** · Grow TT | `will-my-tank-last/dist` | Confirm the sample tomato bed and see when the tank runs short over seven days. Compare rain and dry scenarios, then download the simulated WASA report as a CSV. |
| **The River Turns (Leatherback Watch)** · Resilience TT | `leatherback-watch/dist` | Lead a Grande Rivière beach patrol through four turns as the river rises. Pick two actions per turn to protect nesting turtles, manage visitor safety, and brief responders. Try both historical scenarios and review each debrief. |

The sample workflows run locally. Live weather and rainfall lookups use Open-Meteo. Farm Flood Report’s transcription and Will My Tank Last?’s photo AI download models on first use. Recording and location features depend on browser permissions.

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
