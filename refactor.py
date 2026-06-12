import os
import re

base_dir = r"c:\Users\janan\Desktop\Polar watch"
html_path = os.path.join(base_dir, "index.html")

with open(html_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

css_start, css_end = -1, -1
js_start, js_end = -1, -1
login_start, login_end = -1, -1

for i, line in enumerate(lines):
    if '<style>' in line and css_start == -1:
        css_start = i
    if '</style>' in line and css_end == -1:
        css_end = i
    if '<script>' in line and js_start == -1:
        js_start = i
    if '</script>' in line and js_end == -1:
        js_end = i
    if '<!-- LOGIN MODAL -->' in line and login_start == -1:
        login_start = i

for i in range(login_start, len(lines)):
    if '<div class="shell">' in lines[i]:
        login_end = i - 1
        break

css_lines = lines[css_start+1:css_end]
js_lines = lines[js_start+1:js_end]
login_html_lines = lines[login_start:login_end+1]

os.makedirs(os.path.join(base_dir, 'css'), exist_ok=True)
os.makedirs(os.path.join(base_dir, 'js'), exist_ok=True)

with open(os.path.join(base_dir, 'css', 'styles.css'), 'w', encoding='utf-8') as f:
    f.writelines(css_lines)

js_text = "".join(js_lines)

# Remove the executeLogin function and its associated comment block
js_text = re.sub(r'/\*\s*[═]+\s*LOGIN AUTH\s*[═]+\s*\*/\s*function executeLogin\(\) \{.*?(?=\/\*\s*[═]+\s*BG PARTICLES)', '', js_text, flags=re.DOTALL)

# Remove the legacy global variables for auth
js_text = re.sub(r'let currentUserRole = null; // \'researcher\' or \'individual\'\nlet currentUserName = null;', '', js_text)

js_app_prefix = """
let currentUserRole = sessionStorage.getItem('polar_role');
let currentUserName = sessionStorage.getItem('polar_user');
if(!currentUserRole) {
  window.location.href = 'login.html';
}

document.addEventListener('DOMContentLoaded', () => {
    const roleDisplay = currentUserRole === 'researcher' ? 'RESEARCHER: ' + currentUserName : 'PUBLIC INDIVIDUAL';
    const hlogoP = document.querySelector('.hlogo p');
    if(hlogoP) hlogoP.textContent = `AI Polar Ecosystem Intelligence · ${roleDisplay}`;
    
    if(currentUserRole === 'researcher') {
        setTimeout(() => { if(typeof showResearcherLocation === 'function') showResearcherLocation(); }, 800);
    }
});
"""

with open(os.path.join(base_dir, 'js', 'app.js'), 'w', encoding='utf-8') as f:
    f.write(js_app_prefix + js_text)

js_login = """
function executeLogin() {
  const role = document.getElementById('login-role').value;
  const user = document.getElementById('login-user').value.trim();
  const pass = document.getElementById('login-pass').value;

  if (role === 'researcher' && (!user || !pass)) {
    showToast('Researcher login requires ID and Password');
    return;
  }
  
  sessionStorage.setItem('polar_role', role);
  sessionStorage.setItem('polar_user', user || 'Public User');
  window.location.href = 'index.html';
}

function showToast(msg){
  const t=document.getElementById('toast');
  if(t) {
      t.textContent=msg; t.classList.add('show');
      setTimeout(()=>t.classList.remove('show'),3000);
  }
}
"""
with open(os.path.join(base_dir, 'js', 'login.js'), 'w', encoding='utf-8') as f:
    f.write(js_login)

login_html_doc = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PolarWatch - Secure Login</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Orbitron:wght@500;700;900&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/styles.css">
  <style>
    #login-overlay {{ position: relative !important; background: transparent !important; height: 100vh; }}
  </style>
</head>
<body style="margin:0; overflow:hidden;">
  <video id="bg-video" autoplay loop muted playsinline style="position:fixed;inset:0;width:100vw;height:100vh;object-fit:cover;z-index:0;pointer-events:none;opacity:1.0;">
    <source src="bg.mp4" type="video/mp4">
  </video>
  {"".join(login_html_lines)}
  <div id="toast"></div>
  <script src="js/login.js"></script>
</body>
</html>
"""

login_html_doc = login_html_doc.replace('hidden-login', '')

with open(os.path.join(base_dir, 'login.html'), 'w', encoding='utf-8') as f:
    f.write(login_html_doc)

new_index = (
    lines[:css_start] + 
    ['<link rel="stylesheet" href="css/styles.css">\n'] + 
    lines[css_end+1:login_start] + 
    lines[login_end+1:js_start] + 
    ['<script src="js/app.js"></script>\n'] + 
    lines[js_end+1:]
)

with open(os.path.join(base_dir, 'index.html'), 'w', encoding='utf-8') as f:
    f.writelines(new_index)

print("Refactoring complete.")
