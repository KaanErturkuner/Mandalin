import type { DrawOp } from '../core/annotation';

export interface PlacedImage {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cover: boolean;
}

export interface CompositeJob {
  width: number;
  height: number;
  background: string;
  images: PlacedImage[];
  ops: DrawOp[];
  mime: 'image/jpeg' | 'image/png';
  quality: number;
}

export type CompositeFn = (job: CompositeJob) => Promise<string>;

/** Static page. Jobs arrive with postMessage and return a data URL. */
export const COMPOSITE_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0">
<canvas id="c"></canvas>
<script>
function post(obj){ window.ReactNativeWebView.postMessage(JSON.stringify(obj)); }
function load(src){
  return new Promise(function(resolve, reject){
    var img = new Image();
    img.onload = function(){ resolve(img); };
    img.onerror = function(){ reject(new Error('Görsel yüklenemedi')); };
    img.src = src;
  });
}
function drawCover(ctx, img, cell){
  var ir = img.width / img.height;
  var cr = cell.w / cell.h;
  var sx, sy, sw, sh;
  if (ir > cr) { sh = img.height; sw = sh * cr; sx = (img.width - sw) / 2; sy = 0; }
  else { sw = img.width; sh = sw / cr; sx = 0; sy = (img.height - sh) / 2; }
  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, cell.x, cell.y, cell.w, cell.h);
  ctx.restore();
}
function drawOp(ctx, op){
  ctx.save();
  if (op.op === 'path') {
    ctx.globalAlpha = op.alpha == null ? 1 : op.alpha;
    ctx.lineWidth = op.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = op.color;
    ctx.fillStyle = op.color;
    var p = new Path2D(op.d);
    if (op.fill) ctx.fill(p); else ctx.stroke(p);
  } else if (op.op === 'rect') {
    ctx.lineWidth = op.width;
    ctx.strokeStyle = op.color;
    ctx.fillStyle = op.color;
    if (op.fill) ctx.fillRect(op.x, op.y, op.w, op.h);
    else ctx.strokeRect(op.x, op.y, op.w, op.h);
  } else if (op.op === 'ellipse') {
    ctx.beginPath();
    ctx.lineWidth = op.width;
    ctx.strokeStyle = op.color;
    ctx.ellipse(op.x + op.w / 2, op.y + op.h / 2, Math.max(0.5, Math.abs(op.w) / 2), Math.max(0.5, Math.abs(op.h) / 2), 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (op.op === 'text') {
    ctx.font = '700 ' + op.size + 'px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textBaseline = 'middle';
    if (op.badge) {
      ctx.fillStyle = op.color;
      ctx.beginPath();
      ctx.arc(op.x, op.y, op.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.textAlign = 'center';
      ctx.fillText(op.text, op.x, op.y);
    } else {
      ctx.fillStyle = op.color;
      ctx.textAlign = 'left';
      ctx.fillText(op.text, op.x, op.y);
    }
  }
  ctx.restore();
}
async function run(job){
  if (!job.width || !job.height) throw new Error('Boş tuval');
  var canvas = document.getElementById('c');
  canvas.width = job.width;
  canvas.height = job.height;
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = job.background || '#000000';
  ctx.fillRect(0, 0, job.width, job.height);
  var imgs = [];
  var sources = job.images || [];
  for (var i = 0; i < sources.length; i++) imgs.push(await load(sources[i].src));
  for (var j = 0; j < sources.length; j++) {
    if (sources[j].cover) drawCover(ctx, imgs[j], sources[j]);
    else ctx.drawImage(imgs[j], sources[j].x, sources[j].y, sources[j].w, sources[j].h);
  }
  (job.ops || []).forEach(function(op){ drawOp(ctx, op); });
  return canvas.toDataURL(job.mime || 'image/jpeg', job.quality == null ? 0.92 : job.quality);
}
function receive(event){
  var raw = event && event.data;
  if (!raw || raw === 'undefined') return;
  var job;
  try { job = JSON.parse(raw); } catch (e) { return; }
  run(job).then(function(url){ post({ ok: true, dataUrl: url }); }).catch(function(err){
    post({ ok: false, error: (err && err.message) || 'Birleştirme başarısız' });
  });
}
window.addEventListener('message', receive);
document.addEventListener('message', receive);
post({ ready: true });
</script>
</body></html>`;
