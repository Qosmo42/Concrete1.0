import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QCheckBox
from PyQt5.QtCore import Qt

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setGeometry(450, 250, 400, 300)
        self.checkbox = QCheckBox("Are you alive?", self)
        self.initUI()
    def initUI(self):
        self.checkbox.setGeometry(50, 50, 400, 300)
        self.checkbox.setStyleSheet("font-size:40px;" "font-family: Arial")
        self.checkbox.setChecked(False)

        self.checkbox.stateChanged.connect(self.checkbox_change)

    def checkbox_change(self, state):
        if state == Qt.Checked:
            print("You are indeed alive")
        else:
            print("You are not alive")

app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())











