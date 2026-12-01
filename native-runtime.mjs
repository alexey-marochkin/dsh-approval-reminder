// @ts-check
import { constants, watchFile, unwatchFile } from 'node:fs';
import { copyFile, lstat, mkdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { NativeController } from './native-controller.mjs';

/** SHA-256 по содержимому: путь обработчика неизменен в пределах одной версии бинарника. @param {string} path */
async function digest(path) { return createHash('sha256').update(await readFile(path)).digest('hex'); }

/** Создаёт только собственный каталог; не следует ссылке на подменённый каталог. @param {string} path */
async function directory(path) {
  await mkdir(path,{recursive:true}); const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Каталог обработчика недоступен');
}

/** Из пакета копируется только проверяемый обработчик; существующий файл другой сборки не перезаписывается. @param {string} root */
async function deploy(root) {
  const source = fileURLToPath(new URL('./native/ReminderHost.exe', import.meta.url));
  const hash = await digest(source);
  const bin = join(root,'bin'), dir = join(bin,hash), exe = join(dir,'ReminderHost.exe');
  for (const path of [root,bin,dir]) await directory(path);
  try { await copyFile(source,exe,constants.COPYFILE_EXCL); }
  catch (e) { if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EEXIST') throw e; }
  const info = await lstat(exe);
  if (!info.isFile() || info.isSymbolicLink() || await digest(exe) !== hash) throw Error('Проверка обработчика не пройдена');
  return exe;
}

/** Активирует регистрацию только при явном пользовательском согласии и снимает при отключении или выгрузке. */
export function startNative() {
  const controller = new NativeController();
  const appData = process.env.LOCALAPPDATA, sys = process.env.SystemRoot;
  if (!appData || !sys || !isAbsolute(appData) || !isAbsolute(sys) || basename(process.execPath).toLowerCase() !== 'deepseek harness.exe') return controller;
  const root = join(appData,'dsh-approval-reminder'), marker = join(root,'allow-protocol-v1');
  let revision = 0, disposed = false;
  // Флаг вне DSH-профиля принадлежит пользователю; проверяем его также после асинхронного развёртывания.
  const refresh = async () => {
    const epoch = ++revision;
    try {
      const st = await lstat(marker);
      if (!st.isFile() || st.isSymbolicLink() || st.size > 64 || (await readFile(marker,'utf8')).trim() !== 'dsh-reminder:v1') throw Error('Нет согласия');
      if (disposed || epoch !== revision || controller.child) return;
      const exe = await deploy(root);
      if (disposed || epoch !== revision) return;
      const env = {SystemRoot:sys,WINDIR:sys,LOCALAPPDATA:appData,DSH_NODE_EXECUTABLE:process.execPath};
      const child = spawn(exe,['--serve',String(process.ppid)],{cwd:root,env,windowsHide:true,shell:false,stdio:'pipe'});
      controller.attach(child);
    } catch { if (!disposed && epoch === revision) controller.detach(); }
  };
  const update = () => { void refresh(); };
  watchFile(marker,{interval:1500,persistent:false},update); update();
  controller.dispose = () => { disposed = true; revision++; unwatchFile(marker,update); controller.detach(); };
  return controller;
}
