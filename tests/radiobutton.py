import sys
from PyQt5.QtWidgets import QApplication, QMainWindow, QRadioButton, QButtonGroup

class main_window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setGeometry(450, 250, 700, 500)
        self.radiobutton1 = QRadioButton("MB WAY", self)
        self.radiobutton2 = QRadioButton("PayPal", self)
        self.radiobutton3 = QRadioButton("CashApp", self)

        self.radiobutton4 = QRadioButton("Online", self)
        self.radiobutton5 = QRadioButton("In The Store", self)

        self.button_group1 = QButtonGroup(self)
        self.button_group2 = QButtonGroup(self)

        self.InitUI()
    def InitUI(self):
        self.radiobutton1.setGeometry(10, 10, 300, 100)
        self.radiobutton2.setGeometry(10, 80, 300, 100)
        self.radiobutton3.setGeometry(10, 150, 300, 100)

        self.radiobutton4.setGeometry(350, 10, 300, 100)
        self.radiobutton5.setGeometry(350, 80, 300, 100)

        self.setStyleSheet("QRadioButton{""font-size: 40px;"
                           "font-family: Arial;"
                           # "padding: 10px;"
                           "}")

        self.button_group1.addButton(self.radiobutton4)
        self.button_group1.addButton(self.radiobutton5)

        self.button_group2.addButton(self.radiobutton1)
        self.button_group2.addButton(self.radiobutton2)
        self.button_group2.addButton(self.radiobutton3)

        self.radiobutton1.toggled.connect(self.radiobutton_changed)
        self.radiobutton2.toggled.connect(self.radiobutton_changed)
        self.radiobutton3.toggled.connect(self.radiobutton_changed)

        self.radiobutton4.toggled.connect(self.radiobutton_changed)
        self.radiobutton5.toggled.connect(self.radiobutton_changed)


    def radiobutton_changed(self):
        radiobutton = self.sender()
        if radiobutton.isChecked():
            print(f"{radiobutton.text()} was selected")
            
app = QApplication(sys.argv)
window = main_window()

window.show()
sys.exit(app.exec_())