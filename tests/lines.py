import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QLineEdit, QPushButton

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setGeometry(650, 300, 700, 500)
        self.line_edit = QLineEdit(self)
        self.button = QPushButton("Submit", self)
        self.InitUI()

    def InitUI(self):
        self.line_edit.setGeometry(10, 10, 400, 50)
        self.button.setGeometry(410, 10, 100, 50)
        self.button.setStyleSheet("font-size: 22px;font-weight: bold;font-family: Verdana;")
        self.line_edit.setStyleSheet("font-size: 30px;"
                                     "font-weight: bold;"
                                     "font-family: Verdana;")
        self.line_edit.setPlaceholderText("Enter your name")
        self.button.clicked.connect(self.submit)

    def submit(self):
        text = self.line_edit.text()
        print(f"hello {text}")

app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())