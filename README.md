# Dedekind-Hasse arrangements

Interactive visualization of Euclidean and Dedekind-Hasse arrangements in imaginary quadratic fields.

## Open the app

In the local project folder, double-click [index.html](index.html) to open the explorer in your browser. The scripts and stylesheet sit beside it, and everything runs locally.

## Dedekind–Hasse explorer

Choose a squarefree integer $m<0$ from a short list that includes $-19$, $-43$, $-67$, and $-163$, or enter a custom value. The plot shows disks in the complex plane for the ring of integers $R_m$.

- Each denominator $p$ has a toggle for the disks of radius $1/p$ centered at the points of $(1/p)R_m$. Eligible denominators are $1$, inert primes, and products of inert primes, including prime powers.
- The initial list shows the first 12 eligible denominators in two rows of six (or all available through 256). You can set a denominator limit from 1 to 256. **Full** selects every eligible denominator up to that bound. **Prime** selects $1$ and the inert primes up to the bound. Clicking any number lets you adjust the selection.
- **Minkowski** sets the limit to $\lfloor\sqrt{|\Delta|/3}\rfloor$ and selects every eligible denominator through that limit. For $m=-163$, this selects $1$ through $7$. Changing the field updates the cutoff. If the cutoff exceeds 256, the app shows the required limit and disables this preset.
- Each layer has a color. Choose **Outline**, **Fill**, or **Outline and fill**. The fill is a lighter shade of the outline color. Use **Line thickness** to adjust the outlines from 0.05 to 1 pixel. The default is 0.5 pixels, and outlines scale down on small disks.
- The clarity checkbox preserves the selection for $p=1$. For $p>1$, it keeps only disks with center height $\frac{k}{p}\frac{\sqrt{|m|}}{2}$ for which $\gcd(k,p)=1$. The gap estimate follows the selected disks, including this filter.
- Pan, zoom, or set coordinate bounds with equal unit lengths on both axes. **Show fundamental region** outlines one period of the lattice.
- Disk centers and the coprimality filter start on. The fundamental region starts hidden. **Highlight the gaps** colors the uncovered background bright yellow in every disk style.
- The initial gap proportion uses 8,192 Halton points in one fundamental parallelogram and accounts for disks that cross its edges. **Calculate gap proportion** extends the same sample to 262,144 points. The result is independent of the viewport. “No hits” means every sampled point was covered.
- With fewer than 16 uncovered points in the refined sample, the app subdivides one period. It checks whether an entire rectangle fits strictly inside one disk or misses all disks. Those checks give upper and lower bounds on uncovered area, including any unresolved rectangles when the work limit is reached. A verified zero means the rectangles cover the whole period and each lies inside a selected open disk.

## Try the first layer

The explorer opens with $m=-67$ and the unit disks at the points of $R_{-67}$. Click **2** to switch the $p=2$ layer on and off.

To check the picture, let $\omega=(1+i\sqrt{67})/2$. The point $\omega/2$ lies halfway between two lattice rows and outside the unit disks. Switching on $2$ should place a disk of radius $1/2$ exactly there. Switching it off should reveal the gap again.

Click **Calculate gap proportion** with just layer $1$ selected to see an estimate of about $0.5325$. With layers $1$ and $2$ selected, the refined estimate is about $0.2988$.
