import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QWidget, QHBoxLayout, QPushButton

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setGeometry(650, 300, 700, 500)
        self.button1 = QPushButton("#1", self)
        self.button2 = QPushButton("#2", self)
        self.button3 = QPushButton("#3", self)
        self.InitUI()

    def InitUI(self):
        central_widget = QWidget()
        self.setCentralWidget(central_widget)

        hbox = QHBoxLayout()
        hbox.addWidget(self.button1)
        hbox.addWidget(self.button2)
        hbox.addWidget(self.button3)

        central_widget.setLayout(hbox)

        self.button1.setObjectName("button1")
        self.button2.setObjectName("button2")
        self.button3.setObjectName("button3")

        self.setStyleSheet("""
            QPushButton {
                font-size: 35px;
                font-family: arial;
                font-weight: bold;
                padding: 15px 75px;
                margin: 25px;
                border: 1px solid black;
                border-radius: 10px;
            }
            QPushButton#button1 {
                background-color: red;
            }
            QPushButton#button2 {
                background-color: blue;
            }
            QPushButton#button3 {
                background-color: green;
            }
            QPushButton#button1:hover {
                background-color: blue;
            }
            QPushButton#button2:hover {
                background-color: green;
            }
            QPushButton#button3:hover {
                background-color: red;
            }
        """)

app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())