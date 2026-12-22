# Where did the second tone go?

A recorder samples at 8 kHz. A 2 kHz test tone appears at the expected frequency. Switch the generator to 6 kHz and the recorder still reports 2 kHz. Both readings are consistent with the samples.

## Why the readings agree

For a cosine with zero initial phase, the sampled amplitudes at $f$ and $f_s-f$ are identical. At every integer sample index $n$,

$$
\cos\left(2\pi\frac{f_s-f}{f_s}n\right)
= \cos\left(2\pi n-2\pi\frac{f}{f_s}n\right)
= \cos\left(2\pi\frac{f}{f_s}n\right).
$$

A second acquisition at 16 kHz separates the two possibilities. The 6 kHz tone now lies below the 8 kHz Nyquist frequency.

| Input | Sample rate | Observed | Interpretation |
|------:|------------:|---------:|:---------------|
| 2 kHz | 8 kHz | 2 kHz | In band |
| 6 kHz | 8 kHz | 2 kHz | Folded |
| 6 kHz | 16 kHz | 6 kHz | In band |

## Where to place the filter

Once the two tones produce identical sample sequences, a digital filter receives the same input in both cases. To keep only the lower tone, attenuate the higher one before conversion, or sample fast enough to separate them before digital filtering.
