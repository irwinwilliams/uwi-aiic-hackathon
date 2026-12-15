# Assistive Equipment Finder

A local INCLUDE-TT proof of concept for one job. A child and their family describe a school computer task and get a provider-confirmed time and place to try a relevant device. The provider owns the stock check and booking, and the child and family choose whether to accept an alternative.

## Run the demo

Python 3.10 or newer and a browser are sufficient. Start the app from this directory.

```sh
python3 app.py
```

Open the printed address, usually `http://127.0.0.1:8000/`. Open **Provider desk** in a second tab on the same address and enter the access key printed in the terminal. Both tabs use the same SQLite file. To start a fresh demo without deleting the original, run `python3 app.py --db .state/second-demo.sqlite3`. Use `--port` if port 8000 is busy.

### Walk through the handoff

1. In the catalogue, search for **My child wants to type with one hand**. Request a trial of **Keyboard with keyguard** and keep the trial status page open.
2. In the provider desk, record **On loan** for the keyguard in **Inventory**. Under **Trial requests**, offer **Compact keyboard**.
3. The offer appears automatically on the family's status page. Select **Accept alternative**.
4. The provider desk updates automatically. Choose a time and confirm it, then see the booking in the family tab. The two views preserve the same request and event history. The desk can record attendance once the booked time arrives.

The open desk and family status pages check for changes every few seconds. The family can also choose **Check for an update** when it appears. If the connection drops, the pages keep the last visible status and retry.

The five catalogue entries, provider and bookable slots are fictional. The demo treats checks older than seven days as stale and protects confirmed trials by requiring staff to reopen or complete them before switching the item to on loan. SQLite stores the item, an unguessable request reference, the booking and its event history. Search text stays out of the database and the URL. The provider key protects the local desk during a demo. The family can check a request via its private link. Use fictitious input in the demo. A field pilot would require a provider-owned inventory, agreed access and retention rules, and a way to notify families when appointments change, including families who cannot use the online status page.

## Why it fits INCLUDE-TT

The [challenge brief](https://aiicentre.com/hackathon/briefs/include-tt.html#section-2) asks teams to implement a response to a specific issue in the national disability policy. This prototype addresses the policy's [commitment to resources for accessible and inclusive education](https://www.social.gov.tt/wp-content/uploads/2020/10/National-Policy-of-Persons-with-Disabailities-April-25-2019-1.pdf#page=31). The [Global Disability Fund's Trinidad and Tobago programme](https://globaldisabilityfund.org/programme/trinidadandtobago/) documented fragmented community access to rehabilitation and assistive technology. [NALIS's assistive technology services](https://www.nalis.gov.tt/visually-impaired-services/) provide a local precedent for using equipment with support.

[WHO's priority list](https://www.who.int/publications-detail-redirect/priority-assistive-products-list) is a reference for national priority-setting and procurement. [Guyana's PAHO-supported work](https://www.paho.org/en/news/6-8-2026-guyana-advances-its-assistive-technology-policy-paho-support) is a regional precedent. A published or adopted T&T list remained unverified as of 10 December 2026. T&T was outside the countries listed under [PAHO's 2024–25 indicator 5.5.a](https://pbdigital.paho.org/en/eob-2024-2025/cluster/noncommunicable-diseases-and-their-risk-factors-mental-health-violence-and#heading3589), which covered a subset of countries.

The [2019 Social Sector Investment Programme](https://www.finance.gov.tt/wp-content/uploads/2018/10/Social-Sector-Investment-Programme-2019.pdf#page=105) reported that about 1,000 Disability Assistance Grant recipients had been entered in the confidential National Register of Persons with Disabilities. Current coverage was not verified. The government separately reports developing and updating a [Disability Resource and Referral Database](https://www.finance.gov.tt/wp-content/uploads/2025/12/SSIP-2026-for-Smartphone-27.11.2025.pdf#page=285) for services, organisations and support. Its public documentation did not establish live item-level availability or trial booking. The PoC tests a provider workflow that could be linked from a directory.

## What the PoC can establish

The small Naive Bayes classifier in `matching.py` learns from 30 authored examples across three computer tasks. It points to catalogue entries and falls back to manual browsing when the input gives insufficient evidence. Equipment descriptions, stock, times and trial decisions come from records or staff actions. The test phrases are smoke tests for this small vocabulary. Accuracy on Trinidadian and Tobagonian language and on equivalent descriptions from children and adults is a field question.

Run `python3 -m unittest -v` from this directory. The suite includes the alternative-item journey via HTTP, guarded form submission, out-of-scope queries, stale stock, retries, restarts, and two requests contesting a single slot. The browser journey uses standard form controls and server-rendered pages.

## What would justify a pilot

Observe one family and one provider working through an existing equipment enquiry before showing them the PoC. Then rehearse the same enquiry with a sample record, including an item that turns out to be on loan. Count calls and repeat visits, measure the family's time to a confirmed place and time, and separately record desk effort for keeping stock current and responding to the request. Ask the child whether the trial helped them try the task they chose. Observe the full flow with parents using their own assistive technology.

For the first rehearsal, budget a short session with a family and a provider and limit the catalogue to computer access. Test whether families can find their next step independently and staff can handle exceptions in their existing workflow. A catalogue with provider confirmation on request is a viable direction if the overhead of maintaining live stock outweighs the time it saves. This follows [Great Software in the Age of AI](https://github.com/irwinwilliams/great-software-in-the-age-of-ai/blob/main/README.md)'s approach to observing actual work, comparing effort by participant and revisiting the value claim.

Code is licensed under [Apache 2.0](LICENSE). This documentation is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
