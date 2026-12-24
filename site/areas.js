// Other common names, shown smaller on the buttons.
export const ALIASES = {
  'Programação': 'dev', 'Segurança': 'cyber', 'QA': 'testes',
  'Engenharia': 'de dados', 'Ciência': 'de dados', 'IA generativa': 'GenAI',
  'Mobile': 'apps', 'SAP': 'ERP e TOTVS', 'SRE': 'operações', 'Redes': 'networking', 'Linux': 'servidores',
  'AppSec': 'aplicações', 'Blue Team': 'SOC', 'Red Team': 'pentest', 'GRC': 'compliance', 'Identidade': 'IAM',
  'Testes': 'manuais', 'Automação': 'SDET',
  'UX/UI': 'produto', 'Marca': 'branding', 'Redes sociais': 'social media',
  'Motion': 'vídeo e 3D', 'Pesquisa UX': 'serviços',
};

// Areas, specialties and six terms that recur in their open jobs on Gupy (counted on
// 2026-12-22). Plain JSON after the "=", so that a test can check every term against packs/.
export const AREAS = {
  "Dados e IA": {
    "Análise e BI": ["SQL", "Power BI", "Python", "Excel", "DAX", "ETL"],
    "Engenharia": ["SQL", "ETL", "Databricks", "Azure", "Python", "Git"],
    "Ciência": ["Python", "SQL", "Scikit-learn", "Git", "Pandas", "TensorFlow"],
    "IA generativa": ["Python", "SQL", "RAG", "Azure", "Embeddings", "LangChain"],
    "MLOps": ["Python", "Docker", "Linux", "CI/CD", "Azure", "AWS"]
  },
  "Design": {
    "UX/UI": ["Figma", "Usabilidade", "Sketch", "Adobe XD", "HTML", "CSS"],
    "Gráfico": ["Photoshop", "Illustrator", "InDesign", "Figma", "Tipografia", "Premiere"],
    "Marca": ["Branding", "Photoshop", "InDesign", "Figma", "Storytelling", "Copywriting"],
    "Motion": ["Premiere", "After Effects", "Photoshop", "3D", "Illustrator", "Blender"],
    "Redes sociais": ["Canva", "Storytelling", "Copywriting", "Branding", "Photoshop", "Premiere"],
    "Pesquisa UX": ["Usabilidade", "Figma", "Acessibilidade", "Design system", "Design thinking", "Service design"]
  },
  "Infra e cloud": {
    "DevOps": ["CI/CD", "Kubernetes", "Terraform", "AWS", "Python", "Docker"],
    "Cloud": ["AWS", "Azure", "Terraform", "CI/CD", "Kubernetes", "GCP"],
    "SRE": ["Kubernetes", "CI/CD", "AWS", "Linux", "Terraform", "Grafana"],
    "Redes": ["Cisco", "Fortinet", "VPN", "TCP/IP", "Firewall", "DNS"],
    "Linux": ["Windows", "Linux", "Azure", "DNS", "VMware", "DHCP"],
    "DevSecOps": ["CI/CD", "IAM", "SAST", "Python", "Kubernetes", "OWASP"]
  },
  "Programação": {
    "Backend": ["Java", "Git", "SQL", "AWS", "CI/CD", "Docker"],
    "Frontend": ["React", "Git", "TypeScript", "CI/CD", "JavaScript", "CSS"],
    "Fullstack": ["Git", "React", "Java", "AWS", "CI/CD", "TypeScript"],
    "Mobile": ["Android", "Git", "iOS", "Kotlin", "CI/CD", "Swift"],
    "SAP": ["SAP", "ABAP", "ITIL", "SQL", "Excel", "Power BI"]
  },
  "QA": {
    "Testes": ["SQL", "Postman", "CI/CD", "Java", "Jenkins", "Git"],
    "Automação": ["Java", "Selenium", "Appium", "Jira", "Cucumber", "BDD"]
  },
  "Segurança": {
    "AppSec": ["OWASP", "CI/CD", "SAST", "DAST", "Python", "JWT"],
    "Blue Team": ["SIEM", "SOC", "EDR", "NIST", "WAF", "SOAR"],
    "Red Team": ["Pentest", "OWASP", "Python", "Linux", "API security", "JWT"],
    "GRC": ["LGPD", "NIST", "COBIT", "ISO 22301", "Excel", "Power BI"],
    "Identidade": ["IAM", "PAM", "Python", "LGPD", "Entra ID", "MFA"],
    "DevSecOps": ["CI/CD", "IAM", "SAST", "Python", "Kubernetes", "OWASP"]
  }
};
