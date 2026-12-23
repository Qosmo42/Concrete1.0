class Automovil:
    """Representa un automóvil del mundo real."""

    def __init__(self, marca, modelo, anio, color):
        # Atributos (al menos 3; aquí hay 4 + estado)
        self.marca = marca
        self.modelo = modelo
        self.anio = anio
        self.color = color
        self.encendido = False

    # Método 1: mostrar la información del objeto
    def mostrar_info(self):
        estado = "Encendido" if self.encendido else "Apagado"
        print(f"Auto: {self.marca} {self.modelo} ({self.anio}) | Color: {self.color} | Estado: {estado}")

    # Método 2: cambiar el estado del automóvil
    def encender(self):
        if not self.encendido:
            self.encendido = True
            print(f"El {self.marca} {self.modelo} ha sido encendido.")
        else:
            print(f"El {self.marca} {self.modelo} ya está encendido.")

    # Método 3 (extra opcional): apagar
    def apagar(self):
        if self.encendido:
            self.encendido = False
            print(f"El {self.marca} {self.modelo} se ha apagado.")
        else:
            print(f"El {self.marca} {self.modelo} ya estaba apagado.")


# Creación de al menos dos objetos diferentes
auto1 = Automovil("Toyota", "Corolla", 2022, "Blanco")
auto2 = Automovil("Chevrolet", "Onix", 2024, "Rojo")

# Uso de los métodos
print("--- Objeto 1 ---")
auto1.mostrar_info()
auto1.encender()
auto1.mostrar_info()

print("\n--- Objeto 2 ---")
auto2.mostrar_info()
auto2.encender()
