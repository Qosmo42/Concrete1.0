# BuildSense

**Plan a small hardware build before you cut, print or buy anything.**

## The problem
Students and makers often place electronics by guesswork and choose materials by habit. The result can be overheating, poor balance, weak mounts, wasted material and wasted money. Professional CAD and simulation tools assume knowledge that most beginners don't have yet.

## What BuildSense does
- **Blueprint:** dimensioned drawing, part list, hole positions and a 1:1 drill template (PDF).
- **Forces and efficiency:** load diagrams, bending moment, stress, sag and how much of a material's strength is actually used.
- **Physics checks:** bending, screw shear, twisting, motor or servo torque, thrust-to-weight and heat, each explained in plain English with a fix when it fails.
- **Material choice:** compare seven materials and different thicknesses by weight, cost, strength and stiffness.
- **Wiring:** routes and pin-by-pin tables for line followers, quadruped robots and quadcopters in their standard configurations.
- **Planning:** components, estimated cost, making method and assembly steps.
- **Ask in your own words:** English or Hinglish, using an AI model through OpenRouter.

## How it works
The layout and engineering calculations are ordinary, inspectable code. The AI is used only to read a description and explain results, so the numbers don't come from a language model. The calculations keep working without it.

| File | Role |
|---|---|
| `app.py` | Interface, layout engine, physics checks and drawings |
| `mechanics.py` | Force diagrams and material efficiency |
| `builds.py` | Placement and wiring data for supported builds |

Built with Python, Streamlit, Matplotlib and the OpenRouter API.

## Run it
You need Python 3.11 or newer.

```
pip install -r requirements.txt
streamlit run app.py
```

An OpenRouter API key is optional. Add it in the sidebar under **AI settings**.

## Limits
- Simplified beam formulas give first-pass estimates. This is not finite element analysis.
- Prices, sizes and material properties are typical values. Check them against your actual parts and suppliers.
- Drawings cover the main mounting plate and part placement, not every bracket or moving link.
- Not certified for safety-critical use. Drones need an experienced check and must follow DGCA rules.

## What's next
- Verified parts database with local prices
- Measured test results to check the estimates
- 3D-printable brackets and enclosures

video link - https://drive.google.com/file/d/1LVttZ1picp_6Ul-0TqWkR7gbapVe7d9V/view?usp=drivesdk