function executeLogin() {
  const role = document.getElementById('login-role').value;
  const user = document.getElementById('login-user').value.trim();
  const pass = document.getElementById('login-pass').value;

  if (role === 'researcher' && (!user || !pass)) {
    showToast('Researcher login requires Username and Password');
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
