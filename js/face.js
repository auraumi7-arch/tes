/* face.js — pendaftaran wajah & scan wajah untuk absensi (face-api.js, berjalan di browser).
 * Yang disimpan hanya vektor angka (128 nilai per sampel), BUKAN foto.
 * TODO(backend): (1) vektor wajah = data biometrik siswa, simpan terenkripsi di server dengan persetujuan sekolah/orang tua;
 * (2) jam harus dari server; (3) tambahkan liveness detection agar foto/layar HP tidak bisa menipu scanner;
 * (4) scan dari banyak perangkat butuh database server (localStorage hanya terbaca di browser yang sama). */
const FACE_URL='https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
const FACE_T=0.5,FACE_SAMPLES=3;           /* FACE_T makin kecil = makin ketat */
const detOpt=()=>new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:.6});
let _fm=null;
const loadFace=()=>_fm||(_fm=Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(FACE_URL),faceapi.nets.faceLandmark68Net.loadFromUri(FACE_URL),faceapi.nets.faceRecognitionNet.loadFromUri(FACE_URL)]).catch(e=>{_fm=null;throw e}));
async function openCam(video){
  const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
  video.srcObject=st;await video.play();return st}
const stopCam=st=>st&&st.getTracks().forEach(t=>t.stop());
const camErr=e=>e&&e.name==='NotAllowedError'?'Izin kamera ditolak. Izinkan akses kamera di browser.':'Kamera atau model wajah tidak bisa dimuat. Periksa internet, izin kamera, dan pakai localhost/HTTPS.';
const beep=ok=>{try{const c=new(window.AudioContext||window.webkitAudioContext)(),o=c.createOscillator();o.frequency.value=ok?880:300;o.connect(c.destination);o.start();setTimeout(()=>{o.stop();c.close()},ok?120:320)}catch(e){}};
const hasFace=s=>s.face&&s.face.length;

/* ---------- pendaftaran wajah ---------- */
async function enroll(id,done){
  const s=db.siswa.find(x=>x.id===id),got=[];let stream=null;
  modal(`<h3>Daftarkan wajah · ${s.nama}</h3><p>Hadapkan wajah ke kamera dengan cahaya cukup, tanpa masker atau topi. Ambil ${FACE_SAMPLES} sampel dengan sedikit variasi (lurus, sedikit menoleh).</p><div class="vbox"><video id="fv" muted playsinline></video></div><p id="fs" style="margin-top:10px">Memuat model pengenalan wajah…</p><div class="mf"><button class="btn" data-x>Batal</button><button class="btn pri" id="fc" disabled><i data-lucide="camera"></i>Ambil sampel</button></div>`);
  const mo=new MutationObserver(()=>{if(!$('#fv')){stopCam(stream);mo.disconnect()}});mo.observe($('#modal'),{childList:true,subtree:true});
  try{await loadFace();const st=await openCam($('#fv'));if(!$('#fv')){stopCam(st);return}stream=st;$('#fv').parentElement.style.aspectRatio=`${$('#fv').videoWidth}/${$('#fv').videoHeight}`;$('#fs').textContent='Kamera siap. Tekan "Ambil sampel".';$('#fc').disabled=false}
  catch(e){if($('#fs'))$('#fs').textContent=camErr(e);return}
  $('#fc').onclick=async()=>{
    const b=$('#fc');b.disabled=true;
    const r=await faceapi.detectSingleFace($('#fv'),detOpt()).withFaceLandmarks().withFaceDescriptor();
    if(!r){toast('Wajah tidak terdeteksi. Perbaiki posisi atau cahaya.','warn');b.disabled=false;return}
    got.push(Array.from(r.descriptor).map(x=>+x.toFixed(4)));
    if(got.length<FACE_SAMPLES){$('#fs').textContent=`Sampel ${got.length}/${FACE_SAMPLES} tersimpan. Ubah sedikit pose, lalu ambil lagi.`;b.disabled=false;return}
    s.face=got;DB.log(`${ME.nama} mendaftarkan wajah ${s.nama}`);closeModal();done();toast(`Wajah ${s.nama} berhasil didaftarkan`)};
}
function enrollPage(scope){
  listPage({key:'faces',title:'Data Wajah',sub:'Daftarkan wajah siswa agar bisa dikenali saat scan absensi. Hanya vektor angka yang disimpan, bukan foto.',sk:['nama','nisn','kelas'],
    rows:()=>scope().map(s=>({...s})),
    filters:[['kelas','Semua kelas',()=>[...new Set(scope().map(s=>s.kelas))],r=>r.kelas],['face','Semua status wajah',()=>['Terdaftar','Belum terdaftar'],r=>hasFace(r)?'Terdaftar':'Belum terdaftar']],
    stats:rows=>sc('scan-face','Wajah terdaftar',rows.filter(hasFace).length,`dari ${rows.length} siswa`,'ok')+sc('user-x','Belum terdaftar',rows.filter(r=>!hasFace(r)).length,'','warn'),
    cols:[['Siswa',cn],['NISN',r=>r.nisn],['Kelas',r=>r.kelas],['Status wajah',r=>hasFace(r)?`<span class="pill ok">Terdaftar · ${r.face.length} sampel</span>`:pill('Belum ada')]],
    acts:r=>hasFace(r)?['face','unface']:['face'],
    on:{face:(r,d)=>{if(r.status!=='Aktif')return toast('Siswa nonaktif tidak perlu didaftarkan.','warn');enroll(r.id,d)},
      unface:(r,d)=>ask(`Hapus data wajah <b>${r.nama}</b>? Siswa perlu didaftarkan ulang agar bisa scan.`,()=>{db.siswa.find(x=>x.id===r.id).face=[];DB.log(`${ME.nama} menghapus data wajah ${r.nama}`);d();toast('Data wajah dihapus')},'Ya, hapus')}});
}

/* ---------- aturan pencatatan absensi ---------- */
function markAttendance(s,scope){
  const info=`${s.kelas} · NISN ${s.nisn}`;
  if(s.status!=='Aktif')return['bad','Siswa berstatus nonaktif.',info];
  if(!scope().some(x=>x.id===s.id))return['warn','Siswa ini bukan dari kelas Anda.',info];
  const d=today(),n=nowT();let a=db.absensi.find(x=>x.siswaId===s.id&&x.tanggal===d),k='ok',m;
  if(a&&(a.status==='Izin'||a.status==='Sakit')){k='warn';m=`Hari ini berstatus ${a.status} (pengajuan disetujui).`}
  else if(!a||a.masuk==='-'){
    const [h,mm]=db.settings.masuk.split(':').map(Number),[nh,nm]=n.split(':').map(Number),late=nh*60+nm>h*60+mm+ +db.settings.batas;
    if(!a){a={id:uid(),siswaId:s.id,tanggal:d};db.absensi.unshift(a)}
    Object.assign(a,{masuk:n,pulang:'-',status:late?'Terlambat':'Hadir',metode:'Scan Wajah'});
    k=late?'warn':'ok';m=`Absen masuk ${n} · ${a.status}`;DB.log(`Scan wajah masuk ${s.nama} (${a.status})`);
  }else if(a.pulang==='-'){
    if(n<db.settings.pulang){k='warn';m=`Sudah absen masuk ${a.masuk}. Absen pulang mulai ${db.settings.pulang}.`}
    else{a.pulang=n;m=`Absen pulang ${n}`;DB.log(`Scan wajah pulang ${s.nama}`)}
  }else{k='warn';m=`Sudah lengkap: masuk ${a.masuk}, pulang ${a.pulang}.`}
  return[k,m,info];
}

/* ---------- scan wajah ---------- */
function faceScan(scope){
  const recent=[],seen={},streak={};let on=false,stream=null,matcher=null;
  const stat=()=>{const ids=scope().filter(s=>s.status==='Aktif').map(s=>s.id),rows=db.absensi.filter(a=>a.tanggal===today()&&ids.includes(a.siswaId)),c=cnt(rows);
    return{total:ids.length,hadir:rows.filter(a=>a.masuk!=='-').length,telat:c.Terlambat,izin:c.Izin+c.Sakit,alpa:c.Alpa,belum:ids.length-rows.length}};
  const refresh=()=>{const x=stat();$('#st').innerHTML=sc('user-check','Sudah hadir',x.hadir,`dari ${x.total} siswa aktif`,'ok')+sc('clock','Terlambat',x.telat,'','warn')+sc('file-text','Izin / sakit',x.izin,'','info')+sc('user-x','Alpa',x.alpa,'','bad')+sc('hourglass','Belum scan',x.belum,'','pur');lucide.createIcons()};
  $('#main').innerHTML=`<div class="ph"><div><h1>Scan Wajah</h1><p>Hadapkan wajah siswa ke kamera. Data langsung masuk ke Manajemen Absensi.</p></div><button class="btn" id="tutup"><i data-lucide="user-x"></i>Tutup absensi (belum scan = Alpa)</button></div>
  <div class="stats" id="st"></div>
  <div class="scgrid"><div class="card pad"><h3><i data-lucide="scan-face"></i>Kamera</h3><div class="vbox"><video id="fv" muted playsinline></video><canvas id="fo"></canvas></div>
    <p id="fst" style="margin:10px 0;color:var(--mu)">Kamera belum aktif.</p><div class="row"><button class="btn pri" id="cam"><i data-lucide="camera"></i>Nyalakan kamera</button></div>
    <p style="margin-top:12px"><small>Masuk ${db.settings.masuk} (toleransi ${db.settings.batas} menit) · pulang mulai ${db.settings.pulang}. Petugas wajib memastikan wajah di layar sesuai orang di depan kamera.</small></p></div>
  <div style="display:grid;gap:16px;align-content:start"><div class="res idle" id="res"><i data-lucide="scan-face"></i><b>Menunggu wajah…</b><small>Hasil pengenalan tampil di sini.</small></div>
    <div class="card pad"><h3>Scan terakhir</h3><ul class="acts" id="rc"><li><small>Belum ada scan.</small></li></ul></div></div></div>`;

  const show=(k,t,m,info)=>{
    $('#res').className='res '+k;
    $('#res').innerHTML=`<i data-lucide="${{ok:'check-circle-2',warn:'alert-triangle',bad:'x-circle'}[k]}"></i><b>${t}</b><span>${info||''}</span><p>${m}</p>`;
    recent.unshift({k,t,m,h:nowT()});recent.length=Math.min(recent.length,8);
    $('#rc').innerHTML=recent.map(r=>`<li><span class="ico ${r.k}"><i data-lucide="${r.k==='bad'?'x':'check'}"></i></span><div><p>${r.t}</p><small>${r.h} · ${r.m}</small></div></li>`).join('');
    beep(k!=='bad');refresh()};
  const buildMatcher=()=>{const L=db.siswa.filter(s=>s.status==='Aktif'&&hasFace(s)).map(s=>new faceapi.LabeledFaceDescriptors(s.id,s.face.map(d=>new Float32Array(d))));return L.length?new faceapi.FaceMatcher(L,FACE_T):null};

  const tick=async()=>{
    if(!on)return;const vid=$('#fv'),cv=$('#fo');if(!vid||!cv)return;
    try{
      const res=await faceapi.detectAllFaces(vid,detOpt()).withFaceLandmarks().withFaceDescriptors();
      cv.width=vid.videoWidth;cv.height=vid.videoHeight;const cx=cv.getContext('2d');cx.clearRect(0,0,cv.width,cv.height);cx.lineWidth=3;cx.font='600 18px sans-serif';
      const now=Date.now(),cur={};
      res.forEach(r=>{
        const b=r.detection.box,best=matcher?matcher.findBestMatch(r.descriptor):null,s=best&&best.label!=='unknown'?db.siswa.find(x=>x.id===best.label):null;
        cx.strokeStyle=cx.fillStyle=s?'#16A34A':'#F59E0B';cx.strokeRect(b.x,b.y,b.width,b.height);cx.fillText(s?s.nama:'Tidak dikenal',b.x,Math.max(18,b.y-8));
        if(s){cur[s.id]=1;streak[s.id]=(streak[s.id]||0)+1;
          if(streak[s.id]>=2&&(!seen[s.id]||now-seen[s.id]>10000)){seen[s.id]=now;const [k,m,info]=markAttendance(s,scope);show(k,s.nama,m,info)}}
      });
      Object.keys(streak).forEach(id=>{if(!cur[id])delete streak[id]});
    }catch(e){}
    setTimeout(tick,250);
  };
  const stop=()=>{on=false;stopCam(stream);stream=null;const cv=$('#fo');cv&&cv.getContext('2d').clearRect(0,0,cv.width,cv.height);$('#fst').textContent='Kamera nonaktif.';$('#cam').innerHTML='<i data-lucide="camera"></i>Nyalakan kamera';lucide.createIcons()};
  const start=async()=>{
    if(!window.faceapi)return toast('Library pengenalan wajah gagal dimuat. Periksa koneksi internet.','bad');
    $('#fst').textContent='Memuat model pengenalan wajah (hanya lama saat pertama kali)…';
    try{await loadFace();stream=await openCam($('#fv'));$('#fv').parentElement.style.aspectRatio=`${$('#fv').videoWidth}/${$('#fv').videoHeight}`;
      matcher=buildMatcher();on=true;$('#cam').innerHTML='<i data-lucide="camera-off"></i>Matikan kamera';lucide.createIcons();
      $('#fst').textContent=matcher?'Kamera aktif. Hadapkan wajah ke kamera.':'Kamera aktif, tetapi belum ada wajah terdaftar. Daftarkan di menu Data Wajah.';tick()}
    catch(e){$('#fst').textContent=camErr(e);toast(camErr(e),'bad')}};
  $('#cam').onclick=()=>on?stop():start();
  $('#tutup').onclick=()=>{
    const todo=scope().filter(s=>s.status==='Aktif'&&!db.absensi.some(a=>a.siswaId===s.id&&a.tanggal===today()));
    if(!todo.length)return toast('Semua siswa aktif sudah tercatat hari ini.','warn');
    ask(`Tandai <b>${todo.length} siswa</b> yang belum scan hari ini sebagai <b>Alpa</b>? Siswa yang terlanjur ditandai tetap bisa scan, statusnya akan diperbarui.`,()=>{
      todo.forEach(s=>db.absensi.unshift({id:uid(),siswaId:s.id,tanggal:today(),masuk:'-',pulang:'-',status:'Alpa',metode:'Manual'}));
      DB.log(`${ME.nama} menutup absensi: ${todo.length} siswa ditandai Alpa`);refresh();toast(`${todo.length} siswa ditandai Alpa`)},'Ya, tandai Alpa')};
  refresh();
  if(window.isSecureContext&&navigator.mediaDevices)start();
}
