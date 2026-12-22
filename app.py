
import streamlit as st
import math

st.set_page_config(
    page_title="Square Root Calculator",
    page_icon="√",
    layout="centered"
)

# CSS STYLING
st.markdown("""
<style>

.stApp {
    background: linear-gradient(135deg, #141e30, #243b55);
}

.title {
    color: white;
    text-align: center;
    font-size: 38px;
    font-weight: bold;
}

.subtitle {
    color: #cbd5e1;
    text-align: center;
    font-size: 17px;
}

.question {
    color: white;
    font-size: 16px;
    font-weight: bold;
    margin-top: 20px;
    margin-bottom: 8px;
}

div.stButton > button {
    background-color: #2563eb;
    color: white;
    border-radius: 10px;
    border: none;
    padding: 10px;
    font-weight: bold;
}

div.stButton > button:hover {
    background-color: #1d4ed8;
    color: white;
}

.result {
    background: white;
    color: #141e30;
    padding: 20px;
    border-radius: 12px;
    text-align: center;
    font-size: 24px;
    font-weight: bold;
    margin-top: 20px;
}

.footer {
    color: #cbd5e1;
    text-align: center;
    margin-top: 40px;
    padding: 15px;
}

.creator {
    color: white;
    font-weight: bold;
    font-size: 17px;
    margin-top: 10px;
}

div[role="radiogroup"] label {
    color: white !important;
}

div[role="radiogroup"] p {
    color: white !important;
}

</style>
""", unsafe_allow_html=True)

# TITLE
st.markdown("""
<div class="title">√ Square Root Calculator</div>

<div class="subtitle">
Find the square root of integers and floating-point numbers!
</div>
""", unsafe_allow_html=True)

st.write("")

# FIRST QUESTION
st.markdown(
    '<div class="question">What type of number do you want to use?</div>',
    unsafe_allow_html=True
)

choice = st.radio(
    "Number type",
    ["Float", "Integer"],
    horizontal=True,
    label_visibility="collapsed"
)

# NUMBER INPUT
if choice == "Float":

    number = st.number_input(
        "Enter a floating-point number:",
        value=25.0,
        step=0.1,
        format="%.4f"
    )

else:

    number = st.number_input(
        "Enter an integer:",
        value=25,
        step=1
    )

# SECOND QUESTION
st.markdown(
    '<div class="question">Do you want to check the computer\'s accuracy?</div>',
    unsafe_allow_html=True
)

accuracy = st.radio(
    "Accuracy check",
    ["Yes", "No"],
    horizontal=True,
    label_visibility="collapsed"
)

# CALCULATE BUTTON
if st.button("Calculate Square Root", use_container_width=True):

    if number < 0:

        st.error(
            "Invalid input! Negative numbers do not have real square roots."
        )

    else:

        ans = math.sqrt(number)

        st.markdown(
            f"""
            <div class="result">
                √{number} = {ans:.8f}
            </div>
            """,
            unsafe_allow_html=True
        )

        # ACCURACY CHECK
        if accuracy == "Yes":

            st.subheader("Accuracy Check")

            u = ans * ans

            st.write("**Entered number:**", number)
            st.write("**Computer's answer:**", ans)
            st.write("**Answer multiplied by itself:**", u)

            if math.isclose(u, number):
                st.success("Computer was correct!")
                st.balloons()

            else:
                st.error("The computer's answer was inaccurate.")

        else:

            st.info("Accuracy check skipped.")

# FOOTER
st.markdown("""
<div class="footer">
    Made with ❤️ using Python and Streamlit
</div>
""", unsafe_allow_html=True)

# OWNER CREDIT
st.markdown(
    """
    <div style="
        text-align: center;
        color: white;
        font-size: 17px;
        font-weight: bold;
        margin-top: 10px;
        padding-bottom: 20px;
    ">
        Created by Yuvaan Soni © 2026
    </div>
    """,
    unsafe_allow_html=True
)
