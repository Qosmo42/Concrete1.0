@echo off
python -c "import streamlit, plotly, scipy" 2>nul || (echo Installing required packages... & pip install streamlit plotly scipy pyarrow)
streamlit run fire_dashboard.py
