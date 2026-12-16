import fs from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

if(!process.env.DATABASE_URL){
  console.error('DATABASE_URL is required in .env.local. Configure a dedicated Amayo database.');
  process.exit(1);
}

const sql=postgres(process.env.DATABASE_URL,{ssl:'require',max:1,connect_timeout:15});
const directory=path.join(process.cwd(),'database','migrations');
await sql`CREATE TABLE IF NOT EXISTS amayo_schema_migrations(filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
for(const filename of (await fs.readdir(directory)).filter(name=>name.endsWith('.sql')).sort()){
  const [alreadyApplied]=await sql`SELECT 1 FROM amayo_schema_migrations WHERE filename=${filename}`;
  if(alreadyApplied)continue;
  const contents=await fs.readFile(path.join(directory,filename),'utf8');
  await sql.begin(async tx=>{
    await tx.unsafe(contents);
    await tx`INSERT INTO amayo_schema_migrations(filename) VALUES(${filename})`;
  });
  console.log(`Applied ${filename}`);
}
await sql.end();
console.log('Amayo database migrations are up to date.');
