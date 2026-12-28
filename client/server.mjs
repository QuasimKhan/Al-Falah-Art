import { createServer } from 'node:http';
import render from './api/render.mjs';

const server = createServer(render);

const port = Number(process.env.PORT || 4173);
server.listen(port, '0.0.0.0', () => console.log(`Al-Falah Art web renderer listening on ${port}`));
