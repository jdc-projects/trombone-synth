# Model evaluation

The results are published in the README.

| Study                          | Method                                                                                                                                                                                       | Reports                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Resynthesis                    | Extract curves from each held-out test recording, render, compare                                                                                                                            | Spectral distance, pitch error (cents), loudness error (dB), per voice         |
| MIDI renders vs the real thing | Render each test tune's MIDI through the sampled trombone, Model B and each Model A voice; compare with the real recording in the matching voice after time alignment (dynamic time warping) | Spectral distance, ranking sources against each other and the sampled baseline |
| Professional vs Open           | Same MIDI through both models                                                                                                                                                                | Differences explained by training data                                         |
| Listening test (optional)      | Short blind test with a few listeners                                                                                                                                                        | Real or rendered; which source sounds most like a trombone                     |
| Experiment log                 | Every training run                                                                                                                                                                           | Settings, hardware, duration, cost, result                                     |

Audio is presented side by side, and the write-up is honest about gaps. MIDI renders use the same
conversion code as the app. Metric definitions are fixed in code and stated with the results.
