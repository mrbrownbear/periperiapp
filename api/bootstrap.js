const { getSupabaseAdmin } = require('./_lib/supabase');

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
}

function normalizePayload(body) {
  const payload = typeof body === 'string' ? JSON.parse(body) : body;

  return {
    originalRecipes: Array.isArray(payload?.originalRecipes) ? payload.originalRecipes : [],
    guestRecipes: Array.isArray(payload?.guestRecipes) ? payload.guestRecipes : [],
    guests: Array.isArray(payload?.guests) ? payload.guests : []
  };
}

function mapRecipeRow(row) {
  return {
    id: row.id,
    title: row.title,
    guestId: row.guest_id,
    originalId: row.original_recipe_id,
    servings: row.servings,
    servingSize: row.serving_size,
    guestName: row.guest_name,
    ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
    instructions: Array.isArray(row.instructions) ? row.instructions : [],
    batchCount: row.batch_count && typeof row.batch_count === 'object' ? row.batch_count : {}
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  let supabase;
  try {
    supabase = getSupabaseAdmin();
  } catch (error) {
    sendJson(res, 500, { error: error.message });
    return;
  }

  if (req.method === 'GET') {
    const [guestsResult, recipesResult] = await Promise.all([
      supabase
        .from('peri_prep_guests')
        .select('id,name,created_at')
        .order('created_at', { ascending: true }),
      supabase
        .from('peri_prep_recipes')
        .select('id,title,guest_id,original_recipe_id,servings,serving_size,guest_name,ingredients,instructions,batch_count,is_guest_recipe,created_at')
        .order('created_at', { ascending: true })
    ]);

    if (guestsResult.error) {
      sendJson(res, 500, { error: guestsResult.error.message });
      return;
    }

    if (recipesResult.error) {
      sendJson(res, 500, { error: recipesResult.error.message });
      return;
    }

    const guests = (guestsResult.data || []).map((guest) => ({
      id: guest.id,
      name: guest.name
    }));

    const originalRecipes = [];
    const guestRecipes = [];

    for (const row of recipesResult.data || []) {
      const mapped = mapRecipeRow(row);
      if (row.is_guest_recipe) {
        guestRecipes.push(mapped);
      } else {
        originalRecipes.push(mapped);
      }
    }

    sendJson(res, 200, { originalRecipes, guestRecipes, guests });
    return;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    let payload;

    try {
      payload = normalizePayload(req.body);
    } catch (error) {
      sendJson(res, 400, { error: 'Invalid JSON payload' });
      return;
    }

    const { error } = await supabase.rpc('peri_prep_replace_all_data', {
      p_payload: payload
    });

    if (error) {
      sendJson(res, 500, {
        error: error.message,
        hint: 'Make sure you have run the supplied Supabase SQL script before deploying the Vercel app.'
      });
      return;
    }

    sendJson(res, 200, { success: true });
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed' });
};
