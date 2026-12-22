# Day 7 • Predict the disk centre

## Hour 1 — Choose a question and a metric

Given a release and requested time, predict (x,y) in metres. Start in day7.py. Only train.csv and validation.csv enter this experiment. The 20 rows per scene are correlated. Compute d = 1000 sqrt((xhat-x)^2+(yhat-y)^2) in mm. Average within each scene, then across scenes. Every scene has 20 samples so pooling rows gives the same mean here. A 3 mm horizontal miss and a 4 mm vertical miss produce a 5 mm distance. As secondary checks use the final time and 90th percentile of scene means.

scores.csv stores lengths in centimetres. Axis MAE averages absolute coordinate errors. Axis RMSE squares them before averaging and taking a square root, giving larger misses more influence. For each axis R² = 1 - SSE/SST, where SSE sums squared prediction errors and SST sums squared differences from the validation mean. Negative means worse than that constant reference. R² is not an accuracy percentage.

## Hour 2 — Explain the models

Stationary returns the release centre at every time. Free fall subtracts gt²/2 from height. Once the disk hits the track this unconstrained prediction can go far below ground.

Linear regression fits one affine function per target. It minimizes squared residuals ||XW-Y||², after including an intercept. Setting the derivative to zero gives XᵀXW=XᵀY. A numerical least squares solver avoids computing an explicit inverse. Adding gt²/2 gives a curved basis even though the fitted coefficients still enter linearly.

A regression tree asks threshold questions. For target values [1,2,9,10], a leaf predicts 5.5. A split after 2 makes leaves predicting 1.5 and 9.5. Summed squared error falls from 65 to 1. A forest averages 60 bootstrap-trained trees with at least two rows per leaf. Averaging helps when trees make different errors.

Histogram boosting bins input values and fits successive trees. For half squared loss the negative derivative with respect to a prediction is y - prediction. The next tree approximates that residual. Add 0.08 times its output and repeat for 180 rounds per axis. The two axes use separate boosting models. Internal random-row early stopping is disabled.

## Hour 3 — Differentiate the network

Inputs are standardized using training means and standard deviations. The model maps 12 → 64 → 64 → 2. Hidden layers use ReLU(z) = max(0,z). The output is linear so it can be negative. Labels are converted to centimetres for training and predictions converted back to metres. Total trainable parameters = 12×64 + 64 + 64×64 + 64 + 64×2 + 2 = 5122.

For one neuron with x=2, w=3, b=1 and y=5, z=wx+b=7. ReLU is active so prediction=7 and loss=(7−5)²=4. The local derivatives are 4, 1 and 2. Multiply to get dL/dw=8. With b fixed and simple gradient descent at 0.1, w becomes 2.2, prediction 5.4 and loss 0.16. Run network.py to check the derivative with PyTorch and a symmetric difference quotient.

For a batch with B rows, A0=X, Zl=A(l-1) Wlᵀ + bl and Al=ReLU(Zl) for hidden layers. Output P=Z3. L=sum((P-Y)²)/(2B) since each row has two coordinates. Therefore D3=(P-Y)/B. For each layer dWl=Dlᵀ A(l-1), dbl=sum rows of Dl. Pass back D(l-1)=(Dl Wl) elementwise multiplied by 1[Z(l-1)>0]. Stop at layer 1. This reverse reuse of derivatives is backpropagation.

## Hour 4 — Read network.py alongside the curves

One epoch visits all training rows once. A batch contains up to 256 paired inputs and labels. zero_grad clears accumulated gradients, backward computes derivatives and step updates weights. Adam tracks moving averages m of gradients and v of squared gradients. After bias correction, subtract lr × m_hat/(sqrt(v_hat)+epsilon). Our learning rate is 0.003. A wider train–validation gap can suggest overfitting. Save the lowest validation mean over 80 epochs, not automatically the final epoch. The raw model selected 78 and physics selected 79.

## Hour 5 — Selection and limitations

The frozen candidate is physics.npz with nine schema fields followed by slope_accel, freefall_m, predicted_contact_s in that order. forecast.py takes feature dictionaries and returns metres. The contact estimate comes from release geometry. Actual collision time is excluded. The network has no physics constraint on its outputs. It can cross a boundary or extrapolate badly. Only synthetic scenes in this distribution were evaluated. Day 5 low gravity and bouncy settings exceed the training domain. The finite photo track also differs from the long simulated ground. Keep the test set sealed until design decisions are finished.

Timings are median compute times for five warm calls on 3000 rows. They omit data loading and engineering. Neural inference uses NumPy. No claim about live latency. Sensitivity shuffles one original variable five times and recomputes engineered inputs. Time is shuffled within scenes and material parameters across scenes. The result measures reliance, not causality. Try explaining why a feature can have little effect on average but be critical near a bounce.

## Reproduce in this workspace

The ML environment inherits installed Anaconda packages. Training uses Python 3.13, CPU PyTorch 2.16.0, scikit-learn 1.7.2, NumPy 2.3.5 and Matplotlib 3.10.6. For a fresh environment install requirements-ml.txt separately from simulator requirements. Rebuilding replaces the saved experiments. Seeds control shuffling and initialization. Timings and floating point results may vary.

    $ml = '..\..\work\ml\Scripts\python.exe'
    & $ml network.py
    & $ml day7.py
    & $ml day7.py --mlp
    & $ml report7.py
    & $ml forecast.py

The last command alone verifies the saved candidate and recalculates sensitivity. No training required.
