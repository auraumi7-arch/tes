/* database.js — penyimpanan prototype di localStorage (satu sumber data untuk admin, guru, siswa).
 * TODO(backend): ganti modul ini dengan REST API Laravel + MySQL.
 * Password di sini plaintext HANYA untuk demo; produksi wajib hashing (bcrypt/argon2), session server-side, RBAC, audit log, backup otomatis. */
const DBKEY='smakom_db_v3',p2=n=>String(n).padStart(2,'0');
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const today=()=>iso(new Date()),ago=n=>iso(new Date(Date.now()-n*864e5)),nowT=()=>{const d=new Date();return p2(d.getHours())+':'+p2(d.getMinutes())};
const R=(a,b)=>{const x=Math.sin(a*12.9898+b*78.233)*43758.5453;return x-Math.floor(x)};
let _n=0;const uid=()=>'x'+Date.now().toString(36)+(_n++).toString(36)+Math.random().toString(36).slice(2,5);
const ROLE={superadmin:'Super Admin',admin:'Admin',guru:'Guru',siswa:'Siswa'};

/* Data awal KOSONG. Hanya ada satu akun pengelola agar sistem bisa dibuka pertama kali.
 * Segera ganti password-nya di Pengaturan > Profil admin. */
function seed(){return{accounts:[{id:'a1',nama:'Administrator',username:'admin.smakom',password:'Admin123',role:'superadmin',status:'Aktif',dibuat:today(),email:''}],siswa:[],guru:[],kelas:[],absensi:[],izin:[],log:[],settings:{sekolah:'SMK Komputer Indonesia',alamat:'',email:'',telp:'',masuk:'07:00',pulang:'15:00',batas:'15',hari:'Senin – Jumat',tahun:'2026/2027',semester:'Ganjil',loginSiswa:'NISN',loginGuru:'Username',pwMin:6,statusBaru:'Aktif'}}}

localStorage.removeItem('smakom_db_v2');
let db;try{db=JSON.parse(localStorage.getItem(DBKEY))}catch(e){}
if(!db||!db.settings){db=seed();localStorage.setItem(DBKEY,JSON.stringify(db))}
const DB={save:()=>localStorage.setItem(DBKEY,JSON.stringify(db)),log(m){db.log.unshift({t:Date.now(),msg:m});db.log.length=Math.min(db.log.length,60);DB.save()},reset:()=>localStorage.removeItem(DBKEY)};

/* relasi & helper data */
const sOf=id=>db.siswa.find(s=>s.id===id)||{nama:'(dihapus)',nisn:'-',kelas:'-',jurusan:'-'};
const sv=id=>{const s=sOf(id);return{nama:s.nama,nisn:s.nisn,kelas:s.kelas,jurusan:s.jurusan}};
const absView=()=>db.absensi.map(a=>({...a,...sv(a.siswaId)}));
const randPw=()=>'Sk'+Math.random().toString(36).slice(2,8)+Math.floor(10+Math.random()*90);
const Acc={create(o){const un=(o.username||'').trim();
  if(!o.nama||!un)return'Nama dan username wajib diisi.';
  if(db.accounts.some(a=>a.username.toLowerCase()===un.toLowerCase()))return`Username "${un}" sudah digunakan.`;
  if((o.password||'').length<db.settings.pwMin)return`Password minimal ${db.settings.pwMin} karakter.`;
  if(o.confirm!==undefined&&o.confirm!==o.password)return'Konfirmasi password tidak cocok.';
  const a={id:uid(),nama:o.nama,username:un,password:o.password,role:o.role,status:o.status||'Aktif',dibuat:today(),refId:o.refId||''};
  db.accounts.push(a);DB.log(`Akun ${ROLE[o.role]} ${o.nama} dibuat`);return a}};
function applyIzin(z){let a=db.absensi.find(x=>x.siswaId===z.siswaId&&x.tanggal===z.tanggal);
  if(!a){a={id:uid(),siswaId:z.siswaId,tanggal:z.tanggal,metode:'Manual'};db.absensi.unshift(a)}
  Object.assign(a,{status:z.jenis,masuk:'-',pulang:'-'})}

