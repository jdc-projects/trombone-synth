# Model evaluation

The results are published in the README and on the app's "How it works" page. One command,
`npm run evaluate`, renders everything locally from the deployed models and rewrites the README's
tables and the page's data (`apps/web/src/content/evaluation.json`), with each deployed model's
training run; the commentary beside them is written by hand, in both places.

The published results must be of the deployed models: a test fails when `models.lock.json` names
other releases. Changing a deployed model therefore means running the evaluation again and
rewriting the commentary, the README's training figures and total spend to match.

| Study                          | Method                                                                                                                                                                                       | Reports                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Resynthesis                    | Extract curves from audio no model trained on (each voice's validation takes, and for my voices the test tunes), render, compare                                                             | Spectral distance, pitch error (cents), loudness error (dB), per voice         |
| MIDI renders vs the real thing | Render each test tune's MIDI through the sampled trombone, Model B and each Model A voice; compare with the real recording in the matching voice after time alignment (dynamic time warping) | Spectral distance, ranking sources against each other and the sampled baseline |
| Professional vs Open           | Same MIDI through both models, for every library melody                                                                                                                                      | Pitch error on held and on moving pitch, loudness error, distance between them |
| Listening test (optional)      | Short blind test with a few listeners                                                                                                                                                        | Real or rendered; which source sounds most like a trombone                     |
| Experiment log                 | Every training run                                                                                                                                                                           | Settings, hardware, duration, cost, result                                     |

Audio is presented side by side: in the app, the test tunes' renders beside my recordings; and
every render the evaluation makes is kept in `data/evaluation/renders/`. The write-up is honest
about gaps. MIDI renders use the same conversion code as the app, and the sampled trombone the same
renderer and sound bank. Metric definitions are fixed in code and stated with the results.
