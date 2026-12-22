# Example emails to try

Every person, company and phone number here is made up.
Each email was tested three times in the app with the online AI. The numbers came out the same every time.
Dates and loading notes can be worded a little differently from one time to the next.

**How to use them**

1. Open the app: https://heavy-haul-quote-assistant.vercel.app
2. Click **New quote**.
3. Copy one email below, all of it, including the From and Subject lines. Paste it in the box.
4. Click **Read this email** and wait about 3 seconds.

If you only have two minutes, do number 1, then number 4.
Number 1 shows it working. Number 4 shows it catching a mistake that costs money.

---

## 0. The one from the video

This one is already in the app, so you don't need to paste anything.

1. In the Inbox, click **Quote - transformer to Sudbury**.
2. It shows **Still missing: Height**.
3. Type `3.4 m` in the Height box.

**You should see:** nothing missing, permit "Oversize and overweight", 2 escort vehicles, suggested price **$6,865.65**.

---

## 1. The easy one: everything is there

```text
From: Joanne Pike <jpike@marlowsteam.example>
Subject: Quote for boiler move, Guelph to Ottawa

Hello,

We need one industrial boiler moved from Guelph, ON to Ottawa, ON.

Length 7.6 m
Width 3.5 m
Height 3.7 m
Weight 38,000 kg

It will be ready on January 25. Our crane loads it in Guelph and there is a crane on site in Ottawa.

Please send your price.

Joanne Pike
Marlow Steam
519-555-0163
```

**You should see:** nothing missing, an oversize permit, no escorts, 460 km filled in for you, suggested price **$4,701.73**.

**Then try:** change the waiting time or the profit and watch the total move.

---

## 2. A size and the weight are missing

```text
From: Owen Castell <owen@castellprecast.example>
Subject: Precast beam

Hi, can I get a price to haul a precast concrete beam from Kitchener, ON to Owen Sound, ON? It is 24 m long and 1.2 m wide. We load it, and the site has a crane to take it off.

We want to ship it the first week of February.

Owen Castell
Castell Precast
519-555-0128
```

**You should see:** height and weight missing, and **no price yet**. It doesn't guess.
The reply asking for both is already written at the bottom of the page.

---

## 3. Notes from a phone call, in feet and pounds

```text
Phone call, Dec 21, 2:40 pm
Rick from Alder Ridge Aggregates, 226-555-0191
Dozer going from London ON to Toronto ON
26 ft long, 13'8" wide with the blade on, 11'6" high
86,000 lbs
It runs, they can drive it on and off
Needs it there by January 15
```

**You should see:** the sizes turned into metres (7.92 long, 4.17 wide, 3.51 high) and the weight into 39,009 kg.
An oversize permit, 1 escort in front, 195 km, suggested price **$2,955.24**.

---

## 4. Unclear units: the one that can cost money

```text
From: Sam Ortega <sam@ortegamachine.example>
Subject: press brake

Hey, got a press brake that has to go from Cambridge to North Bay. Its about 20 x 9 x 11 and 45 tons. How much and how soon?

Sam
```

**You should see:** two warnings.

- The sizes have no unit. They could be feet or metres, so it asks.
- "Tons" is unclear. 45 US tons is 40,823 kg and 45 metric tonnes is 45,000 kg. It uses the heavier one until the customer answers.

The price, $4,204.05, is marked as an early estimate only.

---

## 5. A small load that may not need a permit

```text
From: Leah Brandt <leah.brandt@northfieldrentals.example>
Subject: small generator to Kingston

Good morning,

Can you take a generator from Mississauga, ON to Kingston, ON? It is 4.2 m long, 2.3 m wide and 2.4 m high, and weighs 9,500 kg. We have a forklift at both ends that can handle it. Any day in the week of January 11 works.

Leah Brandt
Northfield Rentals
905-555-0174
```

**You should see:** permit "Not sure yet". The size is legal, but the app can't know how the weight sits on the axles, so it asks you.

**Then:** answer **Yes** to "Are the axle weights legal?" in the price section. The permit changes to "Not needed" and the price drops from $3,189.96 to **$2,934.96**.

---

## 6. A route that leaves Ontario

```text
From: Carla Nunez <c.nunez@lakeportpower.example>
Subject: Turbine housing, Hamilton to Cleveland

Hello,

Please quote one turbine housing from Hamilton, Ontario to Cleveland, Ohio.
6.8 m long x 4.1 m wide x 3.3 m high, 31,000 kg.
Ready February 8. Cranes at both ends are arranged by us.

Carla Nunez
Lakeport Power
905-555-0139
```

**You should see:** a warning that the route leaves Ontario, so permits and escorts for other places are **not** included.
You have to type the distance yourself.

---

## 7. Not a request for a price at all

```text
From: Accounts <billing@tirehub.example>
Subject: Invoice 20417 is overdue

Dear customer,

Invoice 20417 for four trailer tires ($2,364.00) was due on December 11, 2026. Please pay it this week to avoid a late fee.

Thank you,
Accounts Receivable
```

**You should see:** "This doesn't look like a request for a price", with a button to file it away.

---

## 8. The customer writes back

Do this one in order:

1. Open **Quote - transformer to Sudbury** in the Inbox.
2. At the bottom, click **Approve and copy**. That is you asking Dana for the height.
3. Click **New quote** and paste this answer:

```text
From: Dana Whitlock <dana.whitlock@pellworth.example>
Subject: Re: Quote - transformer to Sudbury

Sorry, I forgot that one. The height is 3.4 m.

Thanks,
Dana
```

**You should see:** "Dana Whitlock already has an open quote: transformer." Click the link and type `3.4 m` there.

---

## Start over

- **Remove an email you pasted:** open the **Quotes** page and click the bin at the end of its row.
- **Put the built-in examples back:** open the **Rates** page, go down to **Start over** and click **Reset the sample emails**.
