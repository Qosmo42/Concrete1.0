# 🏎️ ApexRL

## Autonomous Self-Improving F1 Driver using Deep Reinforcement Learning

> **ApexRL is a Deep Reinforcement Learning research platform designed to train an autonomous F1 2021 driver that continuously learns from its own driving experience and attempts to minimize lap time.**

The core idea is simple:

```text
OBSERVE
   ↓
ACT
   ↓
DRIVE
   ↓
COMPLETE LAP
   ↓
ANALYZE PERFORMANCE
   ↓
LEARN
   ↓
TRY AGAIN
   ↓
IMPROVE
   ↓
REPEAT
```

Unlike a traditional racing bot that follows a fixed racing line or simply imitates a human driver, ApexRL is designed around **reinforcement learning**.

The agent receives information about the car and track state, chooses driving actions, receives rewards or penalties, and updates its policy based on its experience.

The long-term objective is to determine experimentally how fast the learned driver can become.

---

# 1. Project Vision

ApexRL is not intended to be a simple:

> "AI that drives an F1 car."

The goal is to build a complete autonomous racing research system.

The system should eventually be capable of:

* Understanding live F1 2021 telemetry
* Controlling the car autonomously
* Completing laps without human intervention
* Learning from mistakes
* Improving lap times
* Optimizing individual sectors
* Tracking its personal best
* Tracking theoretical best lap time
* Comparing against reference/human lap times
* Recording every training session
* Resuming training from checkpoints
* Analyzing where time is gained or lost
* Continuously improving its policy

The ultimate experiment is:

> **How fast can a Deep Reinforcement Learning racing agent become if it continuously learns from its own driving experience?**

---

# 2. Target Game

## F1 2021

The initial target platform is:

**F1 2021**

The project will communicate with the game through its UDP telemetry system.

The default telemetry configuration is expected to use:

```text
IP Address:
127.0.0.1

UDP Port:
20777
```

The port and other telemetry settings remain configurable.

The project will use the F1 2021 telemetry data as the primary source of observations for the autonomous driver.

---

# 3. Current Development Strategy

F1 2021 may not always be installed or running during development.

Therefore ApexRL is divided into two major operating modes:

## Mock Mode

Used when F1 2021 is unavailable.

Mock Mode allows development and testing of:

* Gymnasium environment
* PPO
* Reward system
* Lap management
* Sector management
* Personal-best tracking
* Telemetry processing
* Dashboard
* Data analysis
* Checkpoints
* Training pipeline

## Live Mode

Used when F1 2021 is installed and running.

Live Mode connects to:

```text
F1 2021
    ↓
UDP Telemetry
    ↓
ApexRL
    ↓
DRL Agent
    ↓
Controller
    ↓
F1 2021
```

This separation means development does not have to stop while the game is unavailable.

---

# 4. High-Level Architecture

```text
                       ┌──────────────────────┐
                       │       F1 2021        │
                       │                      │
                       │   Simulated Racing   │
                       └──────────┬───────────┘
                                  │
                                  │ UDP Telemetry
                                  ▼
                       ┌──────────────────────┐
                       │  Telemetry System   │
                       │                      │
                       │ Packet Receiver      │
                       │ Packet Parser        │
                       │ State Buffer         │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │ Observation System  │
                       │                      │
                       │ Car State            │
                       │ Motion               │
                       │ Track State          │
                       │ Lap State             │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │ Gymnasium Environment│
                       │                      │
                       │ Observation          │
                       │ Action               │
                       │ Reward               │
                       │ Episode              │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │     PPO Agent        │
                       │                      │
                       │ Neural Network       │
                       │ Policy               │
                       │ Value Function       │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │   Action System      │
                       │                      │
                       │ Steering             │
                       │ Throttle             │
                       │ Brake                │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │     Controller       │
                       └──────────┬───────────┘
                                  │
                                  ▼
                               F1 2021

                                  │
                                  ▼
                       ┌──────────────────────┐
                       │ Performance Engine   │
                       │                      │
                       │ Lap Analysis         │
                       │ Sector Analysis      │
                       │ Personal Best        │
                       │ Theoretical Best     │
                       └──────────┬───────────┘
                                  │
                                  ▼
                       ┌──────────────────────┐
                       │ Dashboard / Logging  │
                       └──────────────────────┘
```

---

# 5. Technology Stack

## Programming

**Python**

Python is used because it provides a strong ecosystem for:

* Reinforcement learning
* Machine learning
* Neural networks
* Numerical computation
* Data analysis
* Visualization
* Experiment tracking

---

## Deep Learning

**PyTorch**

Used for neural-network functionality and future custom policy development.

---

## Reinforcement Learning

**Stable-Baselines3**

Initial algorithm:

**PPO — Proximal Policy Optimization**

Future algorithms may include:

* SAC
* TD3
* Recurrent PPO
* Other continuous-control methods

---

## RL Environment

**Gymnasium**

ApexRL will implement a custom Gymnasium environment representing the F1 driving problem.

---

## Numerical Computing

**NumPy**

Used for:

* Observations
* Actions
* Telemetry processing
* Normalization
* Mathematical operations
* Performance calculations

---

## Data Analysis

**Pandas**

Used for:

* Lap data
* Telemetry logs
* Sector statistics
* Training results
* Experiment comparison

---

## Visualization

Potential tools:

* Matplotlib
* Plotly
* TensorBoard

Used for:

* Training curves
* Lap progression
* Sector performance
* Telemetry analysis
* Reward progression

---

# 6. Deep Reinforcement Learning Concept

ApexRL models driving as a reinforcement-learning problem.

At every moment the agent receives an observation:

```text
Observation
     ↓
Neural Network
     ↓
Policy
     ↓
Action
     ↓
Car
     ↓
Environment changes
     ↓
Reward
     ↓
Learning
```

The agent does not simply receive the correct steering value.

Instead, it learns which actions produce better long-term outcomes.

---

# 7. Agent Observation

The observation represents what the AI knows about the car at a given instant.

Potential information includes:

## Car State

* Speed
* Throttle
* Brake
* Steering
* Gear
* RPM
* DRS
* ERS-related information where useful

## Motion

* World position
* Velocity
* Local velocity
* Acceleration
* Yaw
* Pitch
* Roll
* Angular velocity

## Wheels

* Wheel speeds
* Wheel slip
* Tyre temperature information

## Track

* Track position
* Lap distance
* Lap progress
* Sector
* Track-relative information available through telemetry

## Lap

* Current lap
* Current lap time
* Previous lap time
* Best lap time
* Sector information

## Previous Actions

The agent can also use recent action information to help prevent unstable control behavior.

---

# 8. Observation Normalization

Raw telemetry values have very different ranges.

For example:

```text
Speed:
0 → ~350 km/h

Throttle:
0 → 1

Steering:
-1 → +1

Gear:
1 → 8
```

Feeding these raw values directly into the neural network is not ideal.

ApexRL therefore normalizes observations where appropriate.

The normalization system must:

* Be consistent
* Be configurable
* Avoid information leakage
* Handle invalid values
* Prevent extreme values from destabilizing training

---

# 9. Action Space

The primary action space consists of continuous controls:

```text
STEERING
THROTTLE
BRAKE
```

Normalized representation:

```text
Steering:
[-1, +1]

Throttle:
[0, 1]

Brake:
[0, 1]
```

The action system converts these values into the appropriate controller commands.

---

# 10. Action Smoothing

Raw neural-network outputs can sometimes change rapidly.

ApexRL therefore includes:

* Action smoothing
* Rate limiting
* Dead zones
* Invalid-action protection

The goal is to prevent unrealistic control oscillations.

---

# 11. Reward Function

The reward function is one of the most important components.

The agent should not simply receive:

```text
reward = -lap_time
```

because that would make learning extremely sparse.

Instead, ApexRL uses a combination of dense and sparse rewards.

---

# 12. Positive Rewards

Potential positive rewards include:

### Forward Progress

Reward the car for progressing around the track.

### Track Progress

Reward meaningful advancement through the lap.

### Appropriate Speed

Reward maintaining useful speed where appropriate.

### Staying on Track

Reward successful track adherence.

### Smooth Control

Reward stable control rather than unnecessary steering oscillations.

### Corner Exits

Reward effective acceleration out of corners.

### Sector Completion

Reward successful completion of sectors.

### Lap Completion

Provide a larger reward for completing a valid lap.

### Personal Best

Provide additional reward when a new personal best is achieved.

---

# 13. Negative Rewards

Penalties can include:

* Leaving the track
* Crashing
* Spinning
* Driving backwards
* Becoming stationary
* Excessive steering oscillation
* Unnecessary braking
* Invalid telemetry states

The reward system must remain configurable.

---

# 14. Important Reward Principle

The system must NOT simply teach:

> "Drive as fast as possible everywhere."

A fast lap requires:

```text
Brake
↓
Turn
↓
Rotate
↓
Apex
↓
Accelerate
```

The reward system therefore needs to encourage **lap-time optimization**, not raw speed.

---

# 15. Lap Management

Every valid lap becomes an important training and analysis event.

ApexRL records:

* Lap number
* Lap time
* Sector times
* Average speed
* Maximum speed
* Control statistics
* Reward
* Off-track events
* Crashes
* Other relevant telemetry

Example:

```text
Lap 1     1:59.412
Lap 2     1:57.981
Lap 3     1:56.204
Lap 4     1:55.702
```

The system automatically detects improvements.

---

# 16. Personal Best System

ApexRL maintains:

```text
PERSONAL BEST LAP
BEST SECTOR 1
BEST SECTOR 2
BEST SECTOR 3
```

Whenever the AI achieves a new best:

```text
NEW PERSONAL BEST
```

the corresponding telemetry and model information can be saved.

---

# 17. Theoretical Best Lap

ApexRL also calculates the theoretical best lap.

Suppose:

```text
Best Sector 1 = 30.421
Best Sector 2 = 38.002
Best Sector 3 = 35.912
```

Then:

```text
Theoretical Best =
30.421 + 38.002 + 35.912
```

This gives an estimate of the fastest combination of sectors achieved so far.

This is useful because the AI may have achieved its best Sector 1 on one lap and its best Sector 2 on another.

---

# 18. Sector Analysis

Every sector is analyzed independently.

For each sector ApexRL can track:

* Sector time
* Average speed
* Maximum speed
* Minimum speed
* Throttle usage
* Brake usage
* Steering behavior
* Sector delta

Example:

```text
SECTOR ANALYSIS

Sector 1
AI:      30.821
Best:    30.421
Delta:   +0.400

Sector 2
AI:      37.901
Best:    38.112
Delta:   -0.211

Sector 3
AI:      36.100
Best:    35.900
Delta:   +0.200
```

This allows us to identify where lap time is being gained or lost.

---

# 19. Apex Performance Engine

A major feature of ApexRL is the:

## Apex Performance Engine

After every lap it analyzes:

* Lap time
* Sector times
* Speed
* Braking
* Throttle
* Steering
* Track events
* Personal best
* Theoretical best

It produces a performance report.

Example:

```text
APEX PERFORMANCE REPORT

Last Lap:
1:44.821

Personal Best:
1:43.902

Delta:
+0.919 sec

Sector 1:
+0.201 sec

Sector 2:
+0.531 sec

Sector 3:
+0.187 sec

Largest measured time loss:
Sector 2
```

The system must distinguish measured telemetry from hypotheses about why time was lost.

---

# 20. Continuous Self-Improvement

This is the central concept of ApexRL.

The system repeatedly follows:

```text
                 ┌──────────────┐
                 │   OBSERVE    │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │     ACT      │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │     DRIVE    │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │  GET REWARD  │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │     LEARN    │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │  NEW LAP     │
                 └──────┬───────┘
                        ↓
                 ┌──────────────┐
                 │   IMPROVE    │
                 └──────┬───────┘
                        │
                        └──────────────► REPEAT
```

The goal is not merely to train once.

The goal is to allow the policy to improve through repeated experience.

---

# 21. Curriculum Learning

Training everything at once can be difficult.

ApexRL therefore uses a curriculum.

## Stage 1 — Basic Control

Learn:

* Steering
* Throttle
* Brake

## Stage 2 — Track Survival

Learn:

* Staying on track
* Avoiding crashes
* Maintaining movement

## Stage 3 — Lap Completion

Learn:

* Completing full laps
* Maintaining control

## Stage 4 — Lap-Time Optimization

Learn:

* Faster driving
* Better acceleration
* Better braking

## Stage 5 — Sector Optimization

Learn:

* Which sectors are slow
* How to improve sector performance

## Stage 6 — Corner Optimization

Focus on:

* Braking
* Rotation
* Apex
* Corner exit

## Stage 7 — Personal Best Hunting

The agent attempts to improve its own best lap.

## Stage 8 — Benchmarking

Compare measured AI performance against a defined reference/human lap.

---

# 22. Human Benchmark

ApexRL allows a reference lap time to be entered.

Example:

```text
Reference:
1:43.210

AI:
1:42.604

Difference:
-0.606 sec
```

The system reports the measured difference.

It does not assume that a single lap proves universal superiority.

The purpose is to provide an objective experimental benchmark.

---

# 23. Telemetry System

The telemetry system is responsible for communication with F1 2021.

Architecture:

```text
F1 2021
   ↓
UDP
   ↓
Receiver
   ↓
Packet Parser
   ↓
Telemetry Buffer
   ↓
Observation System
```

The system should handle:

* Packet reception
* Packet parsing
* Packet timestamps
* Packet loss
* Invalid packets
* State buffering
* Telemetry recording

---

# 24. F1 2021 Telemetry Adapter

F1-specific parsing is isolated inside its own adapter.

This prevents game-specific packet structures from spreading throughout the project.

Conceptually:

```text
F1 2021 UDP Packet
        ↓
F1 2021 Parser
        ↓
Standard ApexRL State
        ↓
RL Environment
```

This architecture makes the system easier to maintain.

---

# 25. Telemetry Recording

ApexRL can record telemetry sessions.

Recorded information can later be used for:

* Debugging
* Analysis
* Visualization
* Reward testing
* Replay
* Research

This is especially useful because real-game debugging can be difficult.

---

# 26. Replay System

A recorded telemetry session can be replayed without launching F1 2021.

This allows us to:

* Inspect observations
* Recalculate rewards
* Analyze laps
* Analyze sectors
* Test algorithms
* Debug telemetry
* Generate plots

---

# 27. Mock Environment

The mock environment allows development before F1 2021 is running.

It simulates basic:

* Speed
* Progress
* Steering
* Throttle
* Brake
* Sectors
* Lap completion

The mock environment is NOT intended to reproduce F1 physics accurately.

Its purpose is to test software architecture and RL functionality.

---

# 28. PPO Training

The first RL algorithm is:

## Proximal Policy Optimization

PPO is suitable for the initial project because it is widely used and supports continuous-control problems.

Training involves:

```text
Environment
     ↓
Observation
     ↓
PPO Policy
     ↓
Action
     ↓
Environment
     ↓
Reward
     ↓
Experience
     ↓
Policy Update
```

Training statistics are logged.

---

# 29. Training Checkpoints

ApexRL automatically saves models.

Types include:

```text
latest model
best model
periodic checkpoint
```

This prevents losing training progress.

Training can be resumed.

---

# 30. Experiment Tracking

Every significant training run receives an experiment ID.

Example:

```text
experiments/

run_001/
run_002/
run_003/
```

Each run stores:

* Configuration
* Hyperparameters
* Reward settings
* Model
* Training statistics
* Best lap
* Sector records
* Logs

This allows experiments to be compared scientifically.

---

# 31. Hyperparameter Configuration

Training parameters should not be buried inside Python code.

Configuration files control:

* Learning rate
* Batch size
* Rollout length
* Gamma
* GAE lambda
* Entropy coefficient
* PPO clipping
* Network architecture
* Training timesteps
* Reward weights
* Control frequency

This makes experiments reproducible.

---

# 32. Dashboard

ApexRL will include a live dashboard.

Example:

```text
╔══════════════════════════════════════════╗
║              APEXRL                      ║
║          F1 2021 AI DRIVER               ║
╠══════════════════════════════════════════╣
║ STATUS       CONNECTED                   ║
║ MODE         LIVE                        ║
║ TRAINING     RUNNING                     ║
║                                           
║ LAP          127                         ║
║ CURRENT      1:43.821                    ║
║ LAST LAP     1:43.201                    ║
║ PERSONAL PB  1:42.604                    ║
║ THEORETICAL  1:41.982                    ║
║                                           
║ SECTOR 1     28.421                      ║
║ SECTOR 2     38.102                      ║
║ SECTOR 3     36.081                      ║
║                                           
║ SPEED        287 km/h                    ║
║ THROTTLE     100%                        ║
║ BRAKE        0%                          ║
║ STEERING     +0.12                       ║
╚══════════════════════════════════════════╝
```

The dashboard should remain informative rather than unnecessarily crowded.

---

# 33. Training Visualization

The system should visualize:

* Lap time vs episode
* Personal-best progression
* Sector times
* Reward vs episode
* Episode length
* Speed vs lap distance
* Throttle vs lap distance
* Brake vs lap distance
* Steering vs lap distance
* Track position
* Theoretical-best progression

These visualizations help determine whether the agent is actually learning.

---

# 34. Manual Override

The user must always be able to take control.

A configurable emergency key can immediately disable AI control.

Example:

```text
F8
```

When activated:

```text
AI CONTROL → OFF
MANUAL CONTROL → ON
```

This is especially important during early testing.

---

# 35. Failure Detection

ApexRL must detect:

* Game disconnection
* Telemetry loss
* Invalid telemetry
* Crash
* Spin
* Off-track state
* Stationary state
* Reverse movement
* Controller failure

The system must not silently continue training from invalid states.

---

# 36. Testing

ApexRL includes automated tests for:

* Packet parsing
* Telemetry normalization
* Observation generation
* Action conversion
* Reward calculation
* Lap detection
* Sector detection
* Personal-best logic
* Theoretical-best calculation
* Configuration loading
* Mock environment
* PPO environment compatibility

The goal is to identify software problems before blaming the RL algorithm.

---

# 37. CLI

ApexRL should provide simple commands.

Examples:

### Mock Training

```bash
python scripts/train_mock.py
```

### Test F1 2021 Telemetry

```bash
python scripts/test_f1_2021_connection.py
```

### Test Controller

```bash
python scripts/test_controller.py
```

### Test Environment

```bash
python scripts/test_environment.py
```

### Evaluate Model

```bash
python scripts/evaluate.py
```

### Replay Telemetry

```bash
python scripts/replay.py
```

### Start Dashboard

```bash
python -m apexrl.dashboard.dashboard
```

### Start Live Training

```bash
python -m apexrl.training.train
```

---

# 38. Project Structure

The project is organized into independent systems:

```text
ApexRL/
│
├── config/
│   └── Configuration
│
├── apexrl/
│   ├── telemetry/
│   │   └── F1 2021 communication
│   │
│   ├── environment/
│   │   └── Gymnasium environment
│   │
│   ├── agent/
│   │   └── PPO agent
│   │
│   ├── control/
│   │   └── Game control
│   │
│   ├── racing/
│   │   └── Lap/sector logic
│   │
│   ├── training/
│   │   └── Training pipeline
│   │
│   ├── analysis/
│   │   └── Performance analysis
│   │
│   ├── mock/
│   │   └── Offline environment
│   │
│   └── dashboard/
│       └── Visualization
│
├── scripts/
│   └── Utility commands
│
├── data/
│   └── Recorded data
│
├── models/
│   └── Trained models
│
├── checkpoints/
│   └── Training checkpoints
│
├── experiments/
│   └── Experiment history
│
└── tests/
    └── Automated tests
```

---

# 39. Training Lifecycle

The intended complete lifecycle is:

```text
                    START
                      │
                      ▼
              Initialize ApexRL
                      │
                      ▼
              Check configuration
                      │
                      ▼
               Start environment
                      │
                      ▼
                 Get state
                      │
                      ▼
                PPO chooses action
                      │
                      ▼
                Control F1 car
                      │
                      ▼
              Receive telemetry
                      │
                      ▼
                 Calculate reward
                      │
                      ▼
                Store experience
                      │
                      ▼
               Continue driving
                      │
                      ▼
                 Lap complete?
                    /     \
                  NO       YES
                  │         │
                  │         ▼
                  │    Analyze lap
                  │         │
                  │         ▼
                  │    Compare PB
                  │         │
                  │         ▼
                  │   Update statistics
                  │         │
                  └─────────┤
                            ▼
                       PPO update
                            │
                            ▼
                       Next lap
                            │
                            └──────► REPEAT
```

---

# 40. Milestones

The project will be developed through measurable milestones.

## Milestone 1

Project structure created.

## Milestone 2

Mock telemetry working.

## Milestone 3

Gymnasium environment working.

## Milestone 4

PPO training working in Mock Mode.

## Milestone 5

Reward system validated.

## Milestone 6

Lap and sector management working.

## Milestone 7

Telemetry parser tested.

## Milestone 8

F1 2021 UDP telemetry detected.

## Milestone 9

Live F1 2021 observations working.

## Milestone 10

Controller tested.

## Milestone 11

AI controls F1 2021.

## Milestone 12

AI completes a clean lap.

## Milestone 13

AI begins improving its own lap time.

## Milestone 14

Sector optimization works.

## Milestone 15

Personal-best and theoretical-best systems work.

## Milestone 16

Long-duration training works.

## Milestone 17

Human/reference benchmarking works.

## Milestone 18

Performance ceiling can be experimentally evaluated.

---

# 41. What Success Looks Like

Success is NOT:

> "The program runs."

Success is a progression.

### Level 1

The system receives valid F1 2021 telemetry.

### Level 2

The system correctly understands the car state.

### Level 3

The agent can control the car.

### Level 4

The agent can stay on track.

### Level 5

The agent can complete a lap.

### Level 6

The agent can improve its own lap time.

### Level 7

The agent can improve individual sectors.

### Level 8

The agent can consistently reproduce fast laps.

### Level 9

The agent can approach the best performance it has discovered.

### Level 10

The system can objectively compare its measured performance against a human/reference benchmark.

---

# 42. Important Scientific Principle

ApexRL must not fabricate success.

If the AI has never driven the real game:

```text
STATUS:
WAITING FOR REAL TELEMETRY
```

If the model has only trained in Mock Mode:

```text
STATUS:
MOCK TRAINING ONLY
```

Mock performance must never be presented as F1 2021 performance.

If the AI has not beaten the benchmark:

Do not claim that it has.

All performance claims must come from measured data.

---

# 43. Future Research

Once the baseline system works, ApexRL can evolve into a much larger research platform.

Potential future work:

## Advanced RL

* SAC
* TD3
* Recurrent PPO
* LSTM policies
* Transformer-based policies

## Advanced Perception

* Virtual sensors
* Track geometry estimation
* Racing-line estimation
* Vision-based driving

## Advanced Racing

* Overtaking
* Defensive driving
* Multi-car racing
* Traffic management

## Race Strategy

* Tyre management
* Fuel management
* ERS management
* Pit strategy
* Weather adaptation

## Advanced Learning

* Imitation learning
* Offline RL
* Population-based training
* Evolutionary optimization
* Multi-agent reinforcement learning

These are future research directions and are not required for the initial ApexRL system.

---

# 44. Core Philosophy

ApexRL follows five principles:

### 1. Learn

The agent should learn from experience.

### 2. Measure

Every important performance claim should be measurable.

### 3. Improve

The system should continuously search for better performance.

### 4. Analyze

Every lap should provide useful information.

### 5. Experiment

Different reward functions, algorithms, and configurations should be scientifically testable.

---

# 45. Final Vision

The final vision for ApexRL is:

```text
                  APEXRL
                    │
                    ▼
                F1 2021
                    │
                    ▼
              LIVE TELEMETRY
                    │
                    ▼
             NEURAL POLICY
                    │
                    ▼
               CAR CONTROL
                    │
                    ▼
                 LAP 1
                    │
                    ▼
              PERFORMANCE
                 ANALYSIS
                    │
                    ▼
               PPO UPDATE
                    │
                    ▼
                 LAP 2
                    │
                    ▼
               IMPROVEMENT
                    │
                    ▼
                 LAP 3
                    │
                    ▼
               IMPROVEMENT
                    │
                    ▼
                   ...
                    │
                    ▼
             PERSONAL LIMIT
                    │
                    ▼
          HUMAN BENCHMARK TEST
```

The ultimate objective is not simply to create an AI that can drive.

The objective is to create a system capable of **learning how to race faster through repeated experience**.

---

# 46. ApexRL in One Sentence

> **ApexRL is a self-improving autonomous F1 2021 driver built with Deep Reinforcement Learning that learns from telemetry, optimizes its driving policy, analyzes every lap and sector, and experimentally pushes toward faster lap times.**

---

# 47. Development Status

Current target:

```text
PROJECT:
ApexRL

GAME:
F1 2021

RL:
PPO

FRAMEWORK:
Stable-Baselines3

ENVIRONMENT:
Gymnasium

DEEP LEARNING:
PyTorch

TELEMETRY:
F1 2021 UDP

DEFAULT UDP:
127.0.0.1:20777

CONTROL:
Virtual Controller / Configurable

MODE:
Mock → Live

PRIMARY OBJECTIVE:
Continuous Lap-Time Optimization

ULTIMATE BENCHMARK:
Measured Human/Reference Lap
```

---

# 48. The Ultimate Question

ApexRL is ultimately an experiment.

Not:

> "Can I make an AI drive an F1 car?"

But:

> **"If an autonomous driver is allowed to observe its own performance, learn from its experience, and repeatedly attempt to improve, how close can it get to the performance limit of the simulation?"**

That is the experiment ApexRL is built to answer.
