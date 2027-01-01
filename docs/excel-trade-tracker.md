# Improving my trade tracker

Save a copy of the workbook before you start. Do steps 1 and 2. Step 3 is optional.

## The one formula

P/L = first premium + roll credit - cost to close - fees

- **First premium:** what you got for the first put.
- **Roll credit:** all cash from everything after that (buybacks, shares bought and sold, new puts), including the current put's premium.
- **Cost to close:** the live cost while open, the price you paid once closed.

Open and closed trades use the same formula, so you don't need a separate Rolls P/L column.

## Step 1: Fix the broken formulas

**OPEN TRADES, Remaining DTE shows #REF!**
In R6 enter `=K6-TODAY()`. Do the same in R9, R12 and R15, using that row's K cell.

**Closed Options, new rows would be wrong**
Rows 26 to 105 leave out fees, and row 106 onwards is `#REF!`.

1. In M2 enter `=IF(AND(J2<>"",G2<>""),J2-G2+I2-H2,"")`
2. In O2 enter `=IF(N2<>"",N2*30/MAX(L2,1),"")`. This counts a same-day close as one day instead of showing `#DIV/0!`.
3. Copy L2:O2. Type `L3:O3516` in the Name Box (left of the formula bar), press Enter, then paste.

## Step 2: Remove the Rolls P/L column

On **OPEN TRADES**, change the Total P/L formulas first:

| Cell | New formula |
|---|---|
| S5 | `=-G5+I5+SUM(O6:O6)+SUM(P6:P6)-H5` |
| S8 | `=-G8+I8+SUM(O9:O9)+SUM(P9:P9)-H8` |
| S11 | `=-G11+I11+SUM(O12:O12)+SUM(P12:P12)-H11` |
| S14 | `=-G14+I14+SUM(O15:O15)+SUM(P15:P15)-H14` |

If a trade has more than one leg row, widen both SUM ranges to cover them.

Then delete column J (Rolls P/L). Excel adjusts the other formulas.

**Check:** note each trade's Total P/L before you change anything. It should be the same afterwards. If it differs, look for a typo in Rolls Credit or Rolls P/L.

**Closing a trade:** copy Buy Price, Fees and Rolls Credit across to Closed Options unchanged, add any new fees, and enter the buyback as a negative Sell Price. If it expired, or you sold the shares and sold no new put, enter 0.

## Step 3 (optional): Log each cash movement

This saves you adding up each roll by hand. You type each amount once.

1. Add a sheet called `Log` with these headers in A1:E1: Trade ID, Date, Action, Cash, Fees.
2. Add one row per event. Cash you receive is positive, cash you pay is negative.

| Trade ID | Date | Action | Cash | Fees |
|---|---|---|---|---|
| ABC-1 | (date) | Sold put | 500 | 1 |
| ABC-1 | (date) | Bought back put | -900 | |
| ABC-1 | (date) | Sold put | 1000 | 1 |
| ABC-1 | (date) | Bought shares (assigned) | -10000 | |
| ABC-1 | (date) | Sold shares | 9000 | |
| ABC-1 | (date) | Sold put | 800 | 1 |

These are made-up numbers.

3. Give each trade a Trade ID: column T on OPEN TRADES, column P on Closed Options.
4. On **OPEN TRADES** (after step 2), use this in R for a logged trade. This one is for row 5:

   `=SUMIFS(Log!D:D,Log!A:A,T5)-SUMIFS(Log!E:E,Log!A:A,T5)+SUM(N6:N6)+SUM(O6:O6)`

5. On **Closed Options**, put this in M2 and copy it down to M3516:

   `=IF(P2<>"",SUMIFS(Log!D:D,Log!A:A,P2)-SUMIFS(Log!E:E,Log!A:A,P2),IF(AND(J2<>"",G2<>""),J2-G2+I2-H2,""))`

   Rows without a Trade ID work as before.

For a logged trade, leave Buy Price, Fees, Rolls Credit and Sell Price empty. When you close it, add the buyback to the Log, then move the row and its Trade ID to Closed Options.

**Check:** the example rows above, with a current put row showing Entry Value -800 and P/L Open 300, should give -103.
