/* auth.js — login, sesi, dan proteksi halaman berdasarkan role (SIMULASI frontend).
 * TODO(backend): ganti dengan autentikasi server-side (Laravel Sanctum/session), password hashing, dan middleware RBAC.
 * Proteksi di sini bisa dilewati lewat DevTools; keamanan sebenarnya harus di server. */
const Auth={
  dir:{superadmin:'admin',admin:'admin',guru:'teacher',siswa:'student'},
  me(){const id=sessionStorage.getItem('smk_s')||localStorage.getItem('smk_s');return db.accounts.find(a=>a.id===id&&a.status==='Aktif')||null},
  home:(role,pre='')=>`${pre}${Auth.dir[role]}/dashboard.html`,
  login(u,p,remember){
    const a=db.accounts.find(x=>x.username.toLowerCase()===u.trim().toLowerCase());
    if(!a||a.password!==p)return'Username/NISN atau password salah.';
    if(a.status!=='Aktif')return'Akun Anda nonaktif. Silakan hubungi admin sekolah.';
    sessionStorage.removeItem('smk_s');localStorage.removeItem('smk_s');
    (remember?localStorage:sessionStorage).setItem('smk_s',a.id);return a},
  logout(pre=''){sessionStorage.removeItem('smk_s');localStorage.removeItem('smk_s');location.replace(pre+'login.html')},
  guard(dir){const m=Auth.me();
    if(!m){location.replace('../login.html');return null}
    if(Auth.dir[m.role]!==dir){location.replace('../'+Auth.dir[m.role]+'/dashboard.html');return null}
    return m}
};
