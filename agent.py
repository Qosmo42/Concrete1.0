# 简易智能体作业：内置计算器 skill
def calculator(expression: str):
     # 这就是你的 skill（工具）
     try:
         return str(eval(expression))
     except Exception as e:
         return f"计算出错：{e}"
def agent_run(user_input: str):
     # 智能体自己判断：要不要调用工具
     # 规则：包含数字和运算符号，就调用计算器skill
     calc_symbols = ["+", "-", "*", "/"]
     has_calc = any(s in user_input for s in calc_symbols)
     if has_calc:
         result = calculator(user_input)
         return f"【调用计算器skill】结果：{result}"
     else:
         return "我是带skill工具的简易智能体，你可以发给我数学算式让我计算。"
if __name__ == "__main__":
     print("简易智能体已启动，输入exit退出")
     while True:
         q = input("你：")
         if q == "exit":
             break
         ans = agent_run(q)
         print("智能体：", ans)