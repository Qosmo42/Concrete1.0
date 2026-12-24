import unittest
import random
import time
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import Select
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


class TestSauceDemoFullCycle(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.driver = webdriver.Chrome()
        cls.driver.implicitly_wait(10)
        cls.driver.maximize_window()
        cls.driver.delete_all_cookies()

    @classmethod
    def tearDownClass(cls):
        cls.driver.quit()

    def setUp(self):
        self.driver.delete_all_cookies()
        self.driver.get("https://www.saucedemo.com/")
        self.driver.execute_script("window.localStorage.clear();")
        self.driver.execute_script("window.sessionStorage.clear();")
        self.driver.refresh()

    def tearDown(self):
        pass

    def login(self, username="standard_user", password="secret_sauce"):
        self.driver.find_element(By.ID, "user-name").send_keys(username)
        self.driver.find_element(By.ID, "password").send_keys(password)
        self.driver.find_element(By.ID, "login-button").click()

    def get_cart_count(self):
        badges = self.driver.find_elements(By.CLASS_NAME, "shopping_cart_badge")
        if badges:
            return int(badges[0].text)
        return 0

    def add_random_products(self, count=3):
        add_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button[id^='add-to-cart']")
        selected = random.sample(add_buttons, min(count, len(add_buttons)))
        for btn in selected:
            btn.click()
        return len(selected)


    def test_01_login_success(self):
        self.login()
        products_title = WebDriverWait(self.driver, 10).until(EC.presence_of_element_located((By.CLASS_NAME, "title")))
        self.assertEqual(products_title.text, "Products","Заголовок 'Products' не найден после входа")

    def test_02_add_three_random_products(self):
        self.login()
        added = self.add_random_products(3)
        self.assertEqual(added, 3, "Не удалось добавить 3 товара")
        self.assertEqual(self.get_cart_count(), 3,"Счётчик корзины не равен 3 после добавления")

    def test_03_remove_one_product_from_cart(self):
        self.login()
        self.add_random_products(3)
        self.assertEqual(self.get_cart_count(), 3, "Начальное количество не равно 3")

        self.driver.find_element(By.CLASS_NAME, "shopping_cart_link").click()
        WebDriverWait(self.driver, 10).until(
            EC.presence_of_element_located((By.CLASS_NAME, "cart_item"))
        )

        remove_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button[id^='remove']")
        self.assertTrue(len(remove_buttons) > 0, "Кнопки удаления не найдены")
        remove_buttons[0].click()

        self.assertEqual(self.get_cart_count(), 2,
                         "Счётчик корзины не обновился до 2 после удаления")

        self.driver.find_element(By.ID, "continue-shopping").click()
        WebDriverWait(self.driver, 10).until(EC.presence_of_element_located((By.CLASS_NAME, "inventory_list")))

    def test_04_checkout_form_validation(self):
        self.login()
        self.add_random_products(1)
        self.driver.find_element(By.CLASS_NAME, "shopping_cart_link").click()
        self.driver.find_element(By.ID, "checkout").click()
        self.driver.find_element(By.ID, "continue").click()
        error = WebDriverWait(self.driver, 10).until( EC.presence_of_element_located((By.CSS_SELECTOR, "h3[data-test='error']")))
        self.assertTrue("First Name is required" in error.text or
                        "Last Name is required" in error.text or
                        "Postal Code is required" in error.text,
                        "Сообщение о валидации не появилось")

    def test_05_complete_checkout(self):
        self.login()
        self.add_random_products(2)
        self.driver.find_element(By.CLASS_NAME, "shopping_cart_link").click()
        self.driver.find_element(By.ID, "checkout").click()

        self.driver.find_element(By.ID, "first-name").send_keys("Иван")
        self.driver.find_element(By.ID, "last-name").send_keys("Петров")
        self.driver.find_element(By.ID, "postal-code").send_keys("123456")
        self.driver.find_element(By.ID, "continue").click()

        WebDriverWait(self.driver, 10).until(
            EC.presence_of_element_located((By.CLASS_NAME, "summary_total_label"))
        )
        total_text = self.driver.find_element(By.CLASS_NAME, "summary_total_label").text
        self.assertIn("Total:", total_text, "Итоговая сумма не отображается")

        self.driver.find_element(By.ID, "finish").click()
        success = WebDriverWait(self.driver, 10).until(EC.presence_of_element_located((By.CLASS_NAME, "complete-header")))
        self.assertEqual(success.text, "Thank you for your order!","Сообщение об успешном заказе не появилось")

    def test_06_all_sort_options(self):
        self.login()
        sort_options = ["az", "za", "lohi", "hilo"]
    
        for option in sort_options:
            sort_select = Select(self.driver.find_element(By.CSS_SELECTOR, "[data-test='product-sort-container']"))
            sort_select.select_by_value(option)
            time.sleep(0.5)

            if option == "az":
                names = [e.text for e in self.driver.find_elements( By.CLASS_NAME, "inventory_item_name")]
                self.assertEqual(names, sorted(names), "Сортировка A-Z работает некорректно")

            elif option == "za":
                names = [e.text for e in self.driver.find_elements( By.CLASS_NAME, "inventory_item_name")]
                self.assertEqual(names, sorted(names, reverse=True), "Сортировка Z-A работает некорректно")

            elif option == "lohi":
                prices = [float(e.text.replace("$", "")) for e in self.driver.find_elements( By.CLASS_NAME, "inventory_item_price")]
                self.assertEqual(prices, sorted(prices),  "Сортировка по цене работает некорректно")

            elif option == "hilo":
                prices = [float(e.text.replace("$", "")) for e in self.driver.find_elements(By.CLASS_NAME, "inventory_item_price")]
                self.assertEqual(prices, sorted(prices, reverse=True), "Сортировка по цене (high to low) работает некорректно")

    def test_07_cart_contains_correct_products(self):
        self.login()

        all_names = [e.text for e in self.driver.find_elements(By.CLASS_NAME, "inventory_item_name")]
        target_products = all_names[:2]

        add_buttons = self.driver.find_elements(By.CSS_SELECTOR, "button[id^='add-to-cart']")
        for i in range(2):
            add_buttons[i].click()

        self.driver.find_element(By.CLASS_NAME, "shopping_cart_link").click()

        cart_names = [e.text for e in self.driver.find_elements( By.CLASS_NAME, "inventory_item_name")]
        self.assertEqual(cart_names, target_products,"Товары в корзине не соответствуют добавленным")


if __name__ == '__main__':
    unittest.main(verbosity=2)