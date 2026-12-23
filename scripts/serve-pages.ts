/** Serves the build (dist, or $DIST) under /poker-dojo/, the way GitHub Pages does. */
import express from 'express';

const port = Number(process.env.PORT ?? 4173);
const app = express();
app.use('/poker-dojo', express.static(process.env.DIST ?? 'dist'));
app.listen(port, () => console.log(`http://localhost:${port}/poker-dojo/`));
