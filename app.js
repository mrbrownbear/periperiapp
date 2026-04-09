// API URL
const API_URL = '/api';

// DOM Elements
const recipeList = document.getElementById('recipe-list');

let syncTimeout = null;
let isHydratingFromServer = false;

function getLocalDataSnapshot() {
    const savedOriginalRecipes = localStorage.getItem('originalRecipes');
    const savedGuestRecipes = localStorage.getItem('guestRecipes');
    const savedGuests = localStorage.getItem('guests');

    let localOriginalRecipes = [];
    let localGuestRecipes = [];
    let localGuests = [];

    try {
        localOriginalRecipes = savedOriginalRecipes ? JSON.parse(savedOriginalRecipes) : [];
    } catch (e) {
        console.error('Failed to parse local originalRecipes:', e);
    }

    try {
        localGuestRecipes = savedGuestRecipes ? JSON.parse(savedGuestRecipes) : [];
    } catch (e) {
        console.error('Failed to parse local guestRecipes:', e);
    }

    try {
        localGuests = savedGuests ? JSON.parse(savedGuests) : [];
    } catch (e) {
        console.error('Failed to parse local guests:', e);
    }

    return {
        originalRecipes: Array.isArray(localOriginalRecipes) ? localOriginalRecipes : [],
        guestRecipes: Array.isArray(localGuestRecipes) ? localGuestRecipes : [],
        guests: Array.isArray(localGuests) ? localGuests : []
    };
}

function applyDataSnapshot(snapshot) {
    originalRecipes = Array.isArray(snapshot.originalRecipes) ? snapshot.originalRecipes : [];
    guestRecipes = Array.isArray(snapshot.guestRecipes) ? snapshot.guestRecipes : [];
    guests = Array.isArray(snapshot.guests) ? snapshot.guests : [];

    localStorage.setItem('originalRecipes', JSON.stringify(originalRecipes));
    localStorage.setItem('guestRecipes', JSON.stringify(guestRecipes));
    localStorage.setItem('guests', JSON.stringify(guests));
}

async function loadDataFromServer() {
    try {
        const response = await fetch(`${API_URL}/bootstrap`, {
            method: 'GET',
            headers: {
                'Accept': 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error(`Bootstrap request failed with status ${response.status}`);
        }

        const data = await response.json();
        if (!data || !Array.isArray(data.originalRecipes) || !Array.isArray(data.guestRecipes) || !Array.isArray(data.guests)) {
            throw new Error('Bootstrap payload is invalid');
        }

        return data;
    } catch (error) {
        console.warn('Unable to load data from Supabase bootstrap endpoint:', error);
        return null;
    }
}

async function syncDataToServer() {
    const payload = {
        originalRecipes: Array.isArray(originalRecipes) ? originalRecipes : [],
        guestRecipes: Array.isArray(guestRecipes) ? guestRecipes : [],
        guests: Array.isArray(guests) ? guests : []
    };

    try {
        const response = await fetch(`${API_URL}/bootstrap`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errorText = await response.text();
            throw new Error(errorText || `Sync failed with status ${response.status}`);
        }
    } catch (error) {
        console.error('Supabase sync failed:', error);
    }
}

function scheduleSyncToServer() {
    if (isHydratingFromServer) {
        return;
    }

    if (syncTimeout) {
        clearTimeout(syncTimeout);
    }

    syncTimeout = setTimeout(() => {
        syncTimeout = null;
        syncDataToServer();
    }, 350);
}

const recipeDetail = document.getElementById('recipe-view');
const recipeForm = document.getElementById('recipe-form');
const addRecipeBtn = document.getElementById('add-recipe-btn');
const editRecipeBtn = document.getElementById('edit-recipe-btn');
const deleteRecipeBtn = document.getElementById('delete-recipe-btn');
const searchInput = document.getElementById('recipe-search');
const searchBtn = document.getElementById('search-btn');

// Recipe data
let recipes = [];
let originalRecipes = []; // New: separate storage for original recipes
let guestRecipes = [];    // New: separate storage for guest recipes
let guests = [];
let currentRecipeId = null;
let currentGuestId = null;
let isEditing = false;
let currentBatchCount = 1;

// Combine recipes for display based on current guest
function combineRecipesForDisplay() {
    // Don't modify the global recipes array - create a new display array
    let displayRecipes = [];
    
    if (currentGuestId) {
        // Show original recipes + guest recipes for the selected guest
        displayRecipes = [
            ...originalRecipes,
            ...guestRecipes.filter(r => r.guestId === currentGuestId)
        ];
    } else {
        // Show only original recipes when no guest is selected (All Guests view)
        displayRecipes = [...originalRecipes];
    }
    
    // Update the global recipes array for display purposes only
    recipes = displayRecipes;
}

// Initialize the app
async function init() {
    const localSnapshot = getLocalDataSnapshot();
    const remoteSnapshot = await loadDataFromServer();

    isHydratingFromServer = true;

    if (remoteSnapshot) {
        const remoteHasData = (remoteSnapshot.originalRecipes?.length || 0) > 0 || (remoteSnapshot.guestRecipes?.length || 0) > 0 || (remoteSnapshot.guests?.length || 0) > 0;
        const localHasData = localSnapshot.originalRecipes.length > 0 || localSnapshot.guestRecipes.length > 0 || localSnapshot.guests.length > 0;

        if (remoteHasData) {
            applyDataSnapshot(remoteSnapshot);
        } else if (localHasData) {
            applyDataSnapshot(localSnapshot);
            isHydratingFromServer = false;
            scheduleSyncToServer();
            isHydratingFromServer = true;
        } else {
            applyDataSnapshot({
                originalRecipes: [],
                guestRecipes: [],
                guests: []
            });
        }
    } else {
        applyDataSnapshot(localSnapshot);
    }

    isHydratingFromServer = false;

    // Combine recipes for display (this will be filtered based on current guest)
    combineRecipesForDisplay();

    // Populate guest dropdown
    populateGuestDropdown();
    
    // Render recipe list
    renderRecipeList();

    // Add event listeners
    addRecipeBtn.addEventListener('click', showAddRecipeForm);
    editRecipeBtn.addEventListener('click', handleEditRecipe);
    deleteRecipeBtn.addEventListener('click', handleDeleteRecipe);
    document.getElementById('copy-recipe-btn').addEventListener('click', handleCopyRecipe);
    document.getElementById('save-guest-recipes-btn').addEventListener('click', handleSaveGuestRecipes);
    
    // Batch scaling buttons (guarded for presence when recipe view is rendered dynamically)
    const decBtn = document.querySelector('.decrease-btn');
    const incBtn = document.querySelector('.increase-btn');
    if (decBtn && incBtn) {
        decBtn.addEventListener('click', decreaseBatchCount);
        incBtn.addEventListener('click', increaseBatchCount);
    }
    document.getElementById('cancel-form-btn').addEventListener('click', hideRecipeForm);
    
    // Add debug logging for form submission
    const form = document.getElementById('add-edit-recipe-form');
    if (form) {
        console.log('DEBUG: Form element found, attaching submit listener');
        form.addEventListener('submit', function(e) {
            console.log('DEBUG: Form submit event triggered');
            handleSaveRecipe(e);
        });
    } else {
        console.error('DEBUG: Form element not found!');
    }
    
    // Also add click listener to save button as backup
    const saveBtn = document.getElementById('save-recipe-btn');
    if (saveBtn) {
        console.log('DEBUG: Save button found, attaching click listener');
        saveBtn.addEventListener('click', function(e) {
            console.log('DEBUG: Save button clicked');
            // Check if this is inside a form - if so, let form handle it
            const form = saveBtn.closest('form');
            if (!form) {
                console.log('DEBUG: No form found, handling click directly');
                handleSaveRecipe(e);
            } else {
                console.log('DEBUG: Form found, letting form submit handle it');
            }
        });
    } else {
        console.error('DEBUG: Save button not found!');
    }
    document.getElementById('add-ingredient-btn').addEventListener('click', () => addIngredientRow());
    const addInstructionBtn = document.getElementById('add-instruction-btn');
    if (addInstructionBtn) {
        addInstructionBtn.addEventListener('click', () => addInstructionRow());
    }
    searchBtn.addEventListener('click', handleSearch);
    
    // Real-time search as user types
    searchInput.addEventListener('input', handleSearch);
    
    // Keep Enter key functionality for convenience
    searchInput.addEventListener('keyup', function(e) {
        if (e.key === 'Enter') {
            handleSearch();
        }
    });
    
    // Add guest-related event listeners
    document.getElementById('guest-select').addEventListener('change', handleGuestSelect);
    document.getElementById('add-guest-btn').addEventListener('click', showAddGuestPrompt);
    document.getElementById('delete-guest-btn').addEventListener('click', handleDeleteGuest);
    const createGuestBtn = document.getElementById('create-guest-btn');
    const newGuestInput = document.getElementById('new-guest-name');
    if (createGuestBtn) {
        createGuestBtn.addEventListener('click', () => {
            const name = (newGuestInput ? newGuestInput.value : '').trim();
            if (name) {
                addGuest(name);
                if (newGuestInput) newGuestInput.value = '';
            }
        });
    }
    if (newGuestInput) {
        newGuestInput.addEventListener('keyup', (e) => {
            if (e.key === 'Enter') {
                const name = newGuestInput.value.trim();
                if (name) {
                    addGuest(name);
                    newGuestInput.value = '';
                }
            }
        });
    }
    document.addEventListener('click', (e) => {
        const addBtn = e.target.closest('#add-guest-btn');
        const delBtn = e.target.closest('#delete-guest-btn');
        const createBtn = e.target.closest('#create-guest-btn');
        if (addBtn) {
            e.preventDefault();
            showAddGuestPrompt();
        } else if (delBtn) {
            e.preventDefault();
            handleDeleteGuest();
        } else if (createBtn) {
            e.preventDefault();
            const name = (newGuestInput ? newGuestInput.value : '').trim();
            if (name) {
                addGuest(name);
                if (newGuestInput) newGuestInput.value = '';
            }
        }
    });

    // Export/Import event listeners
    document.getElementById('export-data-btn').addEventListener('click', handleExportData);
    document.getElementById('import-data-btn').addEventListener('click', () => {
        document.getElementById('import-file-input').click();
    });
    document.getElementById('import-file-input').addEventListener('change', handleImportData);

    // Batch modal event listeners
    document.getElementById('close-serving-modal').addEventListener('click', hideServingSizeModal);
    document.getElementById('cancel-serving-modal').addEventListener('click', hideServingSizeModal);
    document.getElementById('save-serving-modal').addEventListener('click', saveRecipesWithServings);

    // Print prep list button (guarded)
    const printBtn = document.getElementById('print-prep-list-btn');
    if (printBtn) {
        printBtn.addEventListener('click', handlePrintPrepList);
    }



    // Load the first recipe if available
    if (recipes.length > 0) {
        selectRecipe(recipes[0].id);
    }
}

// Populate guest dropdown
function populateGuestDropdown() {
    const guestSelect = document.getElementById('guest-select');
    
    // Clear existing options except the first one
    while (guestSelect.options.length > 1) {
        guestSelect.remove(1);
    }
    
    // Add guests to dropdown
    guests.forEach(guest => {
        const option = document.createElement('option');
        option.value = guest.id;
        option.textContent = guest.name;
        guestSelect.appendChild(option);
    });
}

// Handle guest selection
function handleGuestSelect() {
    const guestSelect = document.getElementById('guest-select');
    const selectedGuestId = guestSelect.value;
    const addRecipeBtn = document.getElementById('add-recipe-btn');
    
    console.log('DEBUG: handleGuestSelect called');
    console.log('DEBUG: selectedGuestId from dropdown:', selectedGuestId);
    console.log('DEBUG: selectedGuestId type:', typeof selectedGuestId);
    console.log('DEBUG: selectedGuestId === "":', selectedGuestId === "");
    console.log('DEBUG: !selectedGuestId:', !selectedGuestId);
    
    if (selectedGuestId && selectedGuestId !== "") {
        currentGuestId = selectedGuestId;
        const guest = guests.find(g => g.id === selectedGuestId);
        
        console.log('DEBUG: Setting currentGuestId to:', currentGuestId);
        
        // Show current guest info
        document.getElementById('current-guest').classList.remove('hidden');
        document.getElementById('guest-name-display').textContent = guest.name;
        
        // Keep add recipe button visible when a guest is selected to allow adding recipes for that guest
        if (addRecipeBtn) {
            addRecipeBtn.style.display = 'block';
        }
    } else {
        currentGuestId = null;
        console.log('DEBUG: Setting currentGuestId to null (All Guests view)');
        document.getElementById('current-guest').classList.add('hidden');
        
        // Show add recipe button when no guest is selected (All Guests view)
        if (addRecipeBtn) {
            addRecipeBtn.style.display = 'block';
        }
    }
    
    console.log('DEBUG: Final currentGuestId value:', currentGuestId);
    
    // Update the combined recipes display based on selected guest
    combineRecipesForDisplay();
    
    // Update recipe list based on selected guest
    renderRecipeList();
}

// Show add guest prompt
function showAddGuestPrompt() {
    const inline = document.querySelector('.guest-add-inline');
    const input = document.getElementById('new-guest-name');
    if (inline) {
        const nowHidden = inline.classList.toggle('hidden');
        inline.style.display = nowHidden ? 'none' : 'flex';
        if (!nowHidden && input) {
            input.focus();
            return;
        }
    } else if (input) {
        input.focus();
        return;
    }
    const guestName = prompt('Enter guest name:');
    if (guestName && guestName.trim()) addGuest(guestName.trim());
}

// Add new guest
function addGuest(name) {
    const newGuest = {
        id: Date.now().toString(),
        name: name
    };
    
    guests.push(newGuest);
    saveRecipesToLocalStorage();
    
    // Update dropdown and select the new guest
    populateGuestDropdown();
    
    const guestSelect = document.getElementById('guest-select');
    guestSelect.value = newGuest.id;
    
    // Trigger the change event
    handleGuestSelect();
}

// Render recipe list
function renderRecipeList(filteredRecipes = null) {
    recipeList.innerHTML = '';
    let recipesToRender;
    
    // If filtered recipes are provided (from search), use them directly
    if (filteredRecipes !== null) {
        recipesToRender = filteredRecipes;
    } else {
        // Use the combined recipes that have already been filtered by combineRecipesForDisplay()
        recipesToRender = recipes;
    }
    
    console.log('DEBUG: renderRecipeList called');
    console.log('DEBUG: currentGuestId:', currentGuestId);
    console.log('DEBUG: Total recipes to render:', recipesToRender.length);
    
    if (recipesToRender.length === 0) {
        recipeList.innerHTML = '<li class="no-recipes">No recipes found</li>';
        return;
    }
    
    recipesToRender.forEach(recipe => {
        const li = document.createElement('li');
        li.dataset.id = recipe.id;
        
        // Checkbox for selecting recipe for current guest
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'recipe-select-checkbox';
        checkbox.dataset.id = recipe.originalId || recipe.id; // Use original ID for checkbox
        checkbox.checked = currentGuestId ? (recipe.guestId === currentGuestId) : false;
        
        const titleSpan = document.createElement('span');
        
        // Show batch count in front of recipe title when a guest is selected
        let displayText = recipe.title;
        if (currentGuestId && recipe.batchCount && recipe.batchCount[currentGuestId]) {
            const batchCount = recipe.batchCount[currentGuestId];
            displayText = `${batchCount}x - ${recipe.title}`;
        }
        
        titleSpan.textContent = ' ' + displayText;
        
        li.appendChild(checkbox);
        li.appendChild(titleSpan);
        
        // Clicking the title selects and displays recipe
        titleSpan.addEventListener('click', () => {
            selectRecipe(recipe.id);
        });

        // Clicking the checkbox also selects and displays recipe when checked
        checkbox.addEventListener('change', () => {
            if (checkbox.checked) selectRecipe(recipe.id);
        });

        // Clicking anywhere on the row (except the checkbox) selects the recipe
        li.addEventListener('click', (e) => {
            if (e.target !== checkbox) selectRecipe(recipe.id);
        });
        
        recipeList.appendChild(li);
    });

    // Persist active highlight if a recipe is selected
    if (currentRecipeId) {
        const activeLi = document.querySelector(`#recipe-list li[data-id="${currentRecipeId}"]`);
        if (activeLi) activeLi.classList.add('active');
    }

    // Reapply editing highlight if currently editing
    updateEditingHighlight();
}

// Select and display a recipe
function selectRecipe(id) {
    currentRecipeId = id;
    const recipe = recipes.find(r => r.id === id);
    
    if (!recipe) return;
    
    // Load batch count for this guest and recipe
    if (currentGuestId && recipe.batchCount && recipe.batchCount[currentGuestId]) {
        currentBatchCount = recipe.batchCount[currentGuestId];
    } else {
        currentBatchCount = 1;
    }
    
    // Update batch count display
    updateBatchCountDisplay();
    
    // Update active class in list (robust string match)
    document.querySelectorAll('#recipe-list li').forEach(li => {
        li.classList.remove('active');
        if (String(li.dataset.id) === String(id)) {
            li.classList.add('active');
        }
    });
    
    displayRecipeDetails(recipe);
}

function displayRecipeDetails(recipe) {
    const recipeView = document.getElementById('recipe-view');
    recipeView.dataset.recipeId = recipe.id;

    const ingredientsHtml = (recipe.ingredients || []).map(ing => `
        <li>
            <span class="ingredient-name">${ing.name || ''}</span>
            ${ing.amount ? `<span class="ingredient-amount">${ing.amount}</span>` : ''}
            ${ing.unit ? `<span class="ingredient-unit">${ing.unit}</span>` : ''}
        </li>
    `).join('');

    const instructionsHtml = (recipe.instructions || []).map(inst => `
        <li>${inst || ''}</li>
    `).join('');
    
    // Get client/guest information
    let clientInfo = '';
    if (recipe.guestId) {
        const guest = guests.find(g => g.id === recipe.guestId);
        const guestName = guest ? guest.name : recipe.guestId;
        clientInfo = `
            <div class="recipe-meta-item client-info">
                <i class="fas fa-user-tag"></i>
                <span class="client-label">Client:</span>
                <span id="client-name">${guestName}</span>
            </div>`;
    }
    
    // Show original recipe reference if this is a guest copy
    let originalInfo = '';
    if (recipe.originalId) {
        originalInfo = `
            <div class="recipe-meta-item original-info">
                <i class="fas fa-copy"></i>
                <span class="original-label">Customized from original recipe</span>
            </div>`;
    }
    
    // Calculate total serving size for guest recipes based on batch count
    let totalServingDisplay = recipe.servingSize ?? '--';
    if (recipe.guestId && recipe.servingSize && currentBatchCount > 1) {
        // Parse serving size to extract number for calculation
        const servingSizeMatch = recipe.servingSize.match(/(\d+(?:\.\d+)?)/);
        if (servingSizeMatch) {
            const baseNumber = parseFloat(servingSizeMatch[1]);
            const totalNumber = baseNumber * currentBatchCount;
            totalServingDisplay = recipe.servingSize.replace(/\d+(?:\.\d+)?/, totalNumber.toString());
            totalServingDisplay += ` (${currentBatchCount} batches)`;
        }
    }
    
    recipeView.innerHTML = `
        <div class="recipe-header">
            <h2 id="recipe-title">${recipe.title || 'Untitled Recipe'}</h2>
            <div class="recipe-actions">
                <button id="copy-recipe-btn" class="btn"><i class="fas fa-copy"></i></button>
                <button id="edit-recipe-btn" class="btn"><i class="fas fa-edit"></i></button>
                <button id="delete-recipe-btn" class="btn"><i class="fas fa-trash"></i></button>
            </div>
        </div>
        <div class="recipe-meta">
            <div class="recipe-meta-item">
                <i class="fas fa-utensils"></i>
                <span id="servings">${recipe.servings ?? '--'}</span> batches
            </div>
            <div class="recipe-meta-item">
                <i class="fas fa-users"></i>
                <span id="serving-size">${totalServingDisplay}</span> serving size
            </div>
            ${clientInfo}
            ${originalInfo}
            ${recipe.guestName ? `
            <div class="recipe-meta-item">
                <i class="fas fa-user"></i>
                <span id="guest-name">${recipe.guestName}</span>
            </div>
            ` : ''}
        </div>
        <div class="recipe-section">
            <h3>Ingredients</h3>
            <ul id="ingredients-list" class="ingredients-list">${ingredientsHtml}</ul>
        </div>
        <div class="recipe-section">
            <h3>Instructions</h3>
            <ol id="instructions-list" class="instructions-list">${instructionsHtml}</ol>
        </div>
    `;
    
    // Re-attach event listeners for the new buttons
    const copyBtnEl = document.getElementById('copy-recipe-btn');
    if (copyBtnEl) {
        copyBtnEl.addEventListener('click', handleCopyRecipe);
    }
    document.getElementById('edit-recipe-btn').addEventListener('click', handleEditRecipe);
    document.getElementById('delete-recipe-btn').addEventListener('click', handleDeleteRecipe);
    
    // Show recipe view, hide form
    document.getElementById('recipe-form').style.display = 'none';
    document.getElementById('recipe-view').style.display = 'block';
}

// Show recipe view
function showRecipeView() {
    document.getElementById('recipe-form').style.display = 'none';
    document.getElementById('recipe-view').style.display = 'block';
}

// Show add recipe form
function showAddRecipeForm() {
    // Allow adding recipe without selecting a guest
    isEditing = false;
    currentRecipeId = null;

    const guest = currentGuestId ? guests.find(g => g.id === currentGuestId) : null;
    document.getElementById('form-title').textContent = guest ? `Add New Recipe for ${guest.name}` : 'Add New Recipe';
    document.getElementById('add-edit-recipe-form').reset();

    // Clear ingredients
    document.getElementById('ingredients-container').innerHTML = '';

    // Add empty ingredient row
    addIngredientRow();

    document.getElementById('recipe-view').style.display = 'none';
    document.getElementById('recipe-form').style.display = 'block';
}

// Show edit recipe form
function handleEditRecipe() {
    if (!currentRecipeId) return;
    
    isEditing = true;
    const recipe = recipes.find(r => r.id === currentRecipeId);
    
    if (!recipe) return;
    
    document.getElementById('form-title').textContent = 'Edit Recipe';
    
    // Fill form with recipe data
    document.getElementById('form-recipe-title').value = recipe.title;
    document.getElementById('form-servings').value = recipe.servings;
    document.getElementById('form-serving-size').value = recipe.servingSize || '';
    
    // Fill ingredients
    document.getElementById('ingredients-container').innerHTML = '';
    recipe.ingredients.forEach(ingredient => {
        addIngredientRow(ingredient.amount, ingredient.unit, ingredient.name);
    });
    
    // Show form and hide recipe view
    document.getElementById('recipe-view').style.display = 'none';
    document.getElementById('recipe-form').style.display = 'block';

    // Highlight the recipe being edited in the list
    updateEditingHighlight();
}

// Handle delete recipe
function handleDeleteRecipe() {
    if (!currentRecipeId) return;
    
    if (confirm('Are you sure you want to delete this recipe?')) {
        // Find the recipe to determine which array to delete from
        const recipeToDelete = recipes.find(r => r.id === currentRecipeId);
        
        if (recipeToDelete) {
            if (recipeToDelete.guestId) {
                // Delete from guest recipes
                guestRecipes = guestRecipes.filter(r => r.id !== currentRecipeId);
            } else {
                // Delete from original recipes
                originalRecipes = originalRecipes.filter(r => r.id !== currentRecipeId);
            }
        }
        
        // Also remove from display array
        recipes = recipes.filter(r => r.id !== currentRecipeId);
        
        // Save to localStorage using separate storage
        saveRecipesToLocalStorage();
        
        // Update combined display
        combineRecipesForDisplay();
        renderRecipeList();
        
        // Clear current recipe
        currentRecipeId = null;
        document.getElementById('recipe-title').textContent = 'Select a Recipe';
        document.getElementById('prep-time').textContent = '--';
        document.getElementById('cook-time').textContent = '--';
        document.getElementById('servings').textContent = '--';
        document.getElementById('serving-size').textContent = '--';
        document.getElementById('recipe-image').src = 'placeholder.svg';
        document.getElementById('ingredients-list').innerHTML = '';
        document.getElementById('instructions-list').innerHTML = '';
    }
}

// Show batch size modal for selected recipes
function showServingSizeModal(selectedIds) {
    const modal = document.getElementById('serving-modal');
    const servingRecipesList = document.getElementById('serving-recipes-list');
    
    // Clear previous content
    servingRecipesList.innerHTML = '';
    
    // Create batch input for each selected recipe
    selectedIds.forEach(recipeId => {
        let recipe;
        
        // If a guest is selected, look for guest-specific copy first, then original
        if (currentGuestId) {
            recipe = recipes.find(r => r.guestId === currentGuestId && (String(r.originalId) === String(recipeId) || String(r.id) === String(recipeId)));
        }
        
        // If no guest-specific copy found, look for original recipe
        if (!recipe) {
            recipe = recipes.find(r => String(r.id) === String(recipeId));
        }
        
        if (!recipe) return;
        
        const recipeItem = document.createElement('div');
        recipeItem.className = 'serving-recipe-item';
        
        // Parse serving size to extract number for calculation
        const originalServingSize = String(recipe.servingSize || '');
        const servingSizeMatch = originalServingSize.match(/(\d+(?:\.\d+)?)/);
        const baseServingNumber = servingSizeMatch ? parseFloat(servingSizeMatch[1]) : null;
        
        recipeItem.innerHTML = `
            <div class="serving-recipe-header">
                <span class="serving-recipe-name">${recipe.title}</span>
                ${recipe.servingSize ? `<span class="serving-size-info" data-original-serving="${originalServingSize}" data-base-number="${baseServingNumber}">Serving Size: <span class="calculated-serving">${originalServingSize}</span></span>` : ''}
            </div>
            <div class="serving-input-container">
                <label>Batches:</label>
                <input type="number" class="serving-input" data-recipe-id="${recipe.id}"
                           value="${recipe.servings || 1}" min="0.5" step="0.5" max="50">
            </div>
        `;
        
        servingRecipesList.appendChild(recipeItem);
    });
    
    // Add event listeners for batch input changes
    const servingInputs = servingRecipesList.querySelectorAll('.serving-input');
    servingInputs.forEach(input => {
        input.addEventListener('input', updateCalculatedServingSize);
    });
    
    // Show modal
    modal.classList.remove('hidden');
    
    // Store selected IDs for later use
    modal.dataset.selectedIds = JSON.stringify(selectedIds);
}

function updateCalculatedServingSize(event) {
    const input = event.target;
    const batchCount = parseFloat(input.value) || 1;
    const recipeItem = input.closest('.serving-recipe-item');
    const servingSizeInfo = recipeItem.querySelector('.serving-size-info');
    
    if (servingSizeInfo) {
        const originalServing = servingSizeInfo.dataset.originalServing;
        const baseNumber = parseFloat(servingSizeInfo.dataset.baseNumber);
        const calculatedServingSpan = servingSizeInfo.querySelector('.calculated-serving');
        
        if (baseNumber && calculatedServingSpan) {
            // Calculate new serving size
            const newServingNumber = baseNumber * batchCount;
            // Replace the number in the original serving string
            const updatedServing = originalServing.replace(/\d+(?:\.\d+)?/, newServingNumber.toString());
            calculatedServingSpan.textContent = updatedServing;
        }
    }
}

// Hide batch size modal
function hideServingSizeModal() {
    const modal = document.getElementById('serving-modal');
    modal.classList.add('hidden');
}

// Save recipes with batch sizes
function saveRecipesWithServings() {
    const modal = document.getElementById('serving-modal');
    const selectedIds = JSON.parse(modal.dataset.selectedIds || '[]');
    
    // Get batch sizes from inputs
    const servingInputs = modal.querySelectorAll('.serving-input');
    const servingSizes = {};
    
    servingInputs.forEach(input => {
        const recipeId = input.dataset.recipeId;
        const servings = parseFloat(input.value) || 1;
        servingSizes[recipeId] = servings;
    });
    
    // Create or update copies of selected recipes for this guest with batch sizes
    selectedIds.forEach(recipeId => {
        // Check if guest already has a copy of this recipe
        const existingGuestRecipe = guestRecipes.find(r => 
            r.guestId === currentGuestId && 
            (String(r.originalId) === String(recipeId) || String(r.id) === String(recipeId))
        );
        
        if (existingGuestRecipe) {
            // Update existing guest recipe's servings
            existingGuestRecipe.servings = servingSizes[recipeId] || existingGuestRecipe.servings || 1;
        } else {
            // Create new guest recipe copy from original recipes
            const originalRecipe = originalRecipes.find(r => String(r.id) === String(recipeId));
            if (originalRecipe) {
                const guestRecipeCopy = {
                    ...originalRecipe,
                    id: Date.now() + Math.random(), // Generate unique ID for the copy
                    originalId: originalRecipe.id, // Keep reference to original
                    guestId: currentGuestId,
                    servings: servingSizes[recipeId] || originalRecipe.servings || 1,
                    servingSize: originalRecipe.servingSize // Preserve serving size from original
                };
                guestRecipes.push(guestRecipeCopy);
            }
        }
    });
    
    // Save to separate storage
    saveRecipesToLocalStorage();
    const guestName = guests.find(g => g.id === currentGuestId)?.name || 'guest';
    // alert(`Recipes saved for ${guestName} with batch sizes.`); // Removed confirmation alert
    
    // Update combined recipes and re-render list
    combineRecipesForDisplay();
    hideServingSizeModal();
    renderRecipeList();
}

// Hide recipe form
function hideRecipeForm() {
    // End editing state and remove highlight
    isEditing = false;
    updateEditingHighlight();

    document.getElementById('recipe-form').style.display = 'none';
    document.getElementById('recipe-view').style.display = 'block';
}

// Handle save recipe
function handleSaveRecipe(e) {
    console.log('DEBUG: handleSaveRecipe function called');
    console.log('DEBUG: Event object:', e);
    
    if (e && e.preventDefault) {
        e.preventDefault();
        console.log('DEBUG: preventDefault called');
    }
    
    console.log('DEBUG: currentGuestId at save time:', currentGuestId);
    console.log('DEBUG: isEditing:', isEditing);
    console.log('DEBUG: currentRecipeId:', currentRecipeId);
    
    // Add visual feedback that save is processing
    const saveBtn = document.getElementById('save-recipe-btn');
    const originalText = saveBtn.textContent;
    saveBtn.textContent = 'Saving...';
    saveBtn.disabled = true;
    
    // Get form data
    const title = document.getElementById('form-recipe-title').value;
    const servings = parseFloat(document.getElementById('form-servings').value);
    const servingSize = document.getElementById('form-serving-size').value ? parseInt(document.getElementById('form-serving-size').value) : null;
    
    console.log('DEBUG: Form data - title:', title, 'servings:', servings, 'servingSize:', servingSize);
    
    // Validate required fields
    if (!title || !title.trim()) {
        console.log('DEBUG: Validation failed - no title');
        alert('Please enter a recipe title');
        return;
    }
    
    if (!servings || servings <= 0) {
        console.log('DEBUG: Validation failed - invalid servings');
        alert('Please enter a valid number of batches');
        return;
    }
    
    // Get ingredients
    const ingredients = [];
    const ingredientRows = document.querySelectorAll('#ingredients-container .ingredient-row');
    ingredientRows.forEach(row => {
        const amount = row.querySelector('.ingredient-amount').value;
        const unit = row.querySelector('.ingredient-unit').value;
        const name = row.querySelector('.ingredient-name').value;
        
        if (name.trim()) {
            ingredients.push({ amount, unit, name });
        }
    });
    
    console.log('DEBUG: Ingredients:', ingredients);
    
    // Validate at least one ingredient
    if (ingredients.length === 0) {
        console.log('DEBUG: Validation failed - no ingredients');
        alert('Please add at least one ingredient');
        return;
    }
    
    console.log('DEBUG: All validations passed, proceeding with save');
    
    // Preserve existing instructions when editing; new recipes have none
    const existingRecipe = (isEditing && currentRecipeId) ? recipes.find(r => r.id === currentRecipeId) : null;
    const instructions = existingRecipe ? existingRecipe.instructions : [];
    const batchCount = existingRecipe ? existingRecipe.batchCount : undefined;
    
    // Create recipe object
    const recipe = {
        title,
        servings,
        servingSize,
        ingredients,
        instructions
    };
    
    // Set guestId and guestName based on currently selected guest
    if (currentGuestId) {
        recipe.guestId = currentGuestId;
        const selectedGuest = guests.find(g => g.id === currentGuestId);
        recipe.guestName = selectedGuest ? selectedGuest.name : undefined;
        console.log('DEBUG: Setting guestId to:', currentGuestId, 'guestName to:', recipe.guestName);
    } else {
        // No guest selected - this is an original recipe
        recipe.guestName = undefined;
        console.log('DEBUG: No guest selected, creating original recipe');
    }
    
    // Preserve batch count data if it exists
    if (batchCount) {
        recipe.batchCount = batchCount;
    }
    
    console.log('DEBUG: Final recipe object:', recipe);
    
    if (isEditing && currentRecipeId) {
        console.log('DEBUG: Editing existing recipe with ID:', currentRecipeId);
        // Update existing recipe
        recipe.id = currentRecipeId;
        
        // Find and update in the correct array
        if (recipe.guestId) {
            // This is a guest recipe
            const guestIndex = guestRecipes.findIndex(r => r.id === currentRecipeId);
            if (guestIndex !== -1) {
                guestRecipes[guestIndex] = recipe;
                console.log('DEBUG: Updated guest recipe at index:', guestIndex);
            }
        } else {
            // This is an original recipe
            const originalIndex = originalRecipes.findIndex(r => r.id === currentRecipeId);
            if (originalIndex !== -1) {
                originalRecipes[originalIndex] = recipe;
                console.log('DEBUG: Updated original recipe at index:', originalIndex);
            }
        }
        
        // Also update in display array
        const displayIndex = recipes.findIndex(r => r.id === currentRecipeId);
        if (displayIndex !== -1) {
            recipes[displayIndex] = recipe;
        }
    } else {
        console.log('DEBUG: Creating new recipe');
        // Add new recipe
        recipe.id = Date.now();
        
        // Add to the correct array based on whether a guest is selected
        if (currentGuestId) {
            guestRecipes.push(recipe);
            console.log('DEBUG: Added to guestRecipes array. Total guest recipes:', guestRecipes.length);
            console.log('DEBUG: guestRecipes array:', guestRecipes);
        } else {
            originalRecipes.push(recipe);
            console.log('DEBUG: Added to originalRecipes array. Total original recipes:', originalRecipes.length);
        }
        
        // Also add to display array
        recipes.push(recipe);
        console.log('DEBUG: Added to recipes display array. Total recipes:', recipes.length);
    }
    
    // Save to localStorage using separate storage
    saveRecipesToLocalStorage();
    console.log('DEBUG: Saved to localStorage');
    
    // Update combined display
    combineRecipesForDisplay();
    renderRecipeList();
    console.log('DEBUG: Updated display and rendered recipe list');

    // Return to main page (no recipe selected)
    currentRecipeId = null;
    const titleEl = document.getElementById('recipe-title');
    const servingsEl = document.getElementById('servings');
    const ingListEl = document.getElementById('ingredients-list');
    const instListEl = document.getElementById('instructions-list');
    const imgEl = document.getElementById('recipe-image');
    if (titleEl) titleEl.textContent = 'Select a Recipe';
    if (servingsEl) servingsEl.textContent = '--';
    if (ingListEl) ingListEl.innerHTML = '';
    if (instListEl) instListEl.innerHTML = '';
    if (imgEl) imgEl.src = 'placeholder.svg';

    // End editing state and remove highlight
    isEditing = false;
    updateEditingHighlight();

    hideRecipeForm();
    
    // Re-attach event listeners
    document.getElementById('edit-recipe-btn').addEventListener('click', handleEditRecipe);
    document.getElementById('delete-recipe-btn').addEventListener('click', handleDeleteRecipe);
    
    console.log('DEBUG: Recipe save process completed');
    
    // Re-enable save button
    saveBtn.textContent = originalText;
    saveBtn.disabled = false;
    
    // Show success message
    const selectedGuestName = currentGuestId ? guests.find(g => g.id === currentGuestId)?.name : null;
    if (selectedGuestName) {
        alert(`Recipe "${title}" saved successfully for ${selectedGuestName}!`);
    } else {
        alert(`Recipe "${title}" saved successfully!`);
    }
}

// Add ingredient row
function addIngredientRow(amount = '', unit = '', name = '') {
    const container = document.getElementById('ingredients-container');
    const row = document.createElement('div');
    row.className = 'ingredient-row';
    
    row.innerHTML = `
        <input type="text" class="ingredient-name" placeholder="Ingredient" value="${name}">
        <input type="text" class="ingredient-amount" placeholder="Amount" value="${amount}">
        <input type="text" class="ingredient-unit" placeholder="Unit" value="${unit}">
        <button type="button" class="remove-ingredient-btn"><i class="fas fa-times"></i></button>
    `;
    
    // Add tab navigation functionality
    const nameInput = row.querySelector('.ingredient-name');
    const amountInput = row.querySelector('.ingredient-amount');
    const unitInput = row.querySelector('.ingredient-unit');
    
    // Tab from name to amount
    nameInput.addEventListener('keydown', function(e) {
        if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            amountInput.focus();
        }
    });
    
    // Tab from amount to unit
    amountInput.addEventListener('keydown', function(e) {
        if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            unitInput.focus();
        }
    });
    
    // Tab from unit to next ingredient or add new ingredient
    unitInput.addEventListener('keydown', function(e) {
        if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            const nextRow = row.nextElementSibling;
            if (nextRow) {
                // Focus on the next ingredient row's name field
                nextRow.querySelector('.ingredient-name').focus();
            } else {
                // Add new ingredient row and focus on its name field
                const newRow = addIngredientRow();
                newRow.querySelector('.ingredient-name').focus();
            }
        }
    });
    
    row.querySelector('.remove-ingredient-btn').addEventListener('click', function() {
        if (container.children.length > 1) {
            container.removeChild(row);
        }
    });
    
    container.appendChild(row);
    return row;
}

// Add instruction row
function addInstructionRow(text = '') {
    const container = document.getElementById('instructions-container');
    const row = document.createElement('div');
    row.className = 'instruction-row';
    
    row.innerHTML = `
        <textarea class="instruction-text" placeholder="Step instruction">${text}</textarea>
        <button type="button" class="remove-instruction-btn"><i class="fas fa-times"></i></button>
    `;
    
    row.querySelector('.remove-instruction-btn').addEventListener('click', function() {
        if (container.children.length > 1) {
            container.removeChild(row);
        }
    });
    
    container.appendChild(row);
    return row;
}

// Handle search
function handleSearch() {
    console.log('Search function called!');
    const searchTerm = searchInput.value.toLowerCase().trim();
    
    // Reload recipes from localStorage to ensure we have the latest data
    const savedOriginalRecipes = localStorage.getItem('originalRecipes');
    const savedGuestRecipes = localStorage.getItem('guestRecipes');
    
    if (savedOriginalRecipes) {
        try {
            originalRecipes = JSON.parse(savedOriginalRecipes);
            console.log('Loaded original recipes from localStorage:', originalRecipes);
        } catch (e) {
            console.error('Error parsing original recipes from localStorage:', e);
        }
    }
    
    if (savedGuestRecipes) {
        try {
            guestRecipes = JSON.parse(savedGuestRecipes);
            console.log('Loaded guest recipes from localStorage:', guestRecipes);
        } catch (e) {
            console.error('Error parsing guest recipes from localStorage:', e);
        }
    }
    
    // Combine recipes for display
    combineRecipesForDisplay();
    
    console.log('Search term:', searchTerm);
    console.log('Total recipes available:', recipes.length);
    console.log('Current recipes array:', recipes);
    
    if (!searchTerm) {
        console.log('No search term, showing all recipes');
        renderRecipeList();
        return;
    }
    
    if (recipes.length === 0) {
        console.log('No recipes found in memory or localStorage');
        renderRecipeList([]);
        return;
    }
    
    const filteredRecipes = recipes.filter(recipe => {
        console.log('Checking recipe:', recipe.title);
        
        // Search in title
        if (recipe.title && recipe.title.toLowerCase().includes(searchTerm)) {
            console.log('Found match in title:', recipe.title);
            return true;
        }
        
        // Search in ingredients
        if (recipe.ingredients && Array.isArray(recipe.ingredients)) {
            const hasIngredient = recipe.ingredients.some(ingredient => 
                ingredient.name && ingredient.name.toLowerCase().includes(searchTerm)
            );
            
            if (hasIngredient) {
                console.log('Found match in ingredients for recipe:', recipe.title);
                return true;
            }
        }
        
        return false;
    });
    
    console.log('Filtered recipes count:', filteredRecipes.length);
    console.log('Filtered recipes:', filteredRecipes);
    renderRecipeList(filteredRecipes);
}

// Save recipes to localStorage
function saveRecipesToLocalStorage() {
    localStorage.setItem('originalRecipes', JSON.stringify(originalRecipes));
    localStorage.setItem('guestRecipes', JSON.stringify(guestRecipes));
    localStorage.setItem('guests', JSON.stringify(guests));
    scheduleSyncToServer();
}

// Handle adding a recipe to the current guest
function handleAddRecipeToGuest() {
    if (!currentGuestId) {
        alert('Please select a guest first!');
        return;
    }
    showAddRecipeForm();
}

// Handle saving all recipes for the current guest
function handleSaveGuestRecipes() {
    if (!currentGuestId) {
        alert('Please select a guest first!');
        return;
    }
    
    // Read selected recipes from checkboxes
    const selectedIds = Array.from(document.querySelectorAll('#recipe-list .recipe-select-checkbox:checked'))
        .map(cb => cb.dataset.id);
    
    if (selectedIds.length === 0) {
        alert('Please select at least one recipe to save.');
        return;
    }
    
    // Show batch size modal
        showServingSizeModal(selectedIds);
}

// Increase batch count
function increaseBatchCount() {
    if (!currentRecipeId) return;
    
    currentBatchCount++;
    updateBatchCountDisplay();
    updateScaledIngredients();
    
    // Save batch count for this guest and recipe
    saveBatchCount();
}

// Decrease batch count
function decreaseBatchCount() {
    if (!currentRecipeId || currentBatchCount <= 1) return;
    
    currentBatchCount--;
    updateBatchCountDisplay();
    updateScaledIngredients();
    
    // Save batch count for this guest and recipe
    saveBatchCount();
}

// Update batch count display
function updateBatchCountDisplay() {
    const batchCountEl = document.getElementById('batch-count');
    if (batchCountEl) {
        batchCountEl.textContent = currentBatchCount;
    }
}

// Update ingredients with scaled amounts
function updateScaledIngredients() {
    const recipe = recipes.find(r => r.id === currentRecipeId);
    if (!recipe) return;
    
    renderIngredients(recipe.ingredients);
}

// Render ingredients
function renderIngredients(ingredients) {
    const ingredientsList = document.getElementById('ingredients-list');
    ingredientsList.innerHTML = '';
    
    ingredients.forEach(ingredient => {
        const li = document.createElement('li');
        
        // Scale the amount based on batch count
        const scaledAmount = ingredient.amount * currentBatchCount;
        
        li.innerHTML = `
            <div class="ingredient-row">
                <span class="ingredient-amount">${scaledAmount}</span>
                <span class="ingredient-unit">${ingredient.unit}</span>
                <span class="ingredient-name">${ingredient.name}</span>
            </div>
        `;
        ingredientsList.appendChild(li);
    });
}

// Save batch count for current guest and recipe
function saveBatchCount() {
    if (!currentGuestId || !currentRecipeId) return;
    
    // Find the recipe
    const recipeIndex = recipes.findIndex(r => r.id === currentRecipeId);
    if (recipeIndex === -1) return;
    
    // Update or add batchCount property
    recipes[recipeIndex].batchCount = recipes[recipeIndex].batchCount || {};
    recipes[recipeIndex].batchCount[currentGuestId] = currentBatchCount;
    
    // Save to localStorage
    saveRecipesToLocalStorage();
}

// Export all data (original recipes, guest recipes, and guests) as JSON
async function handleExportData() {
    // Always export the authoritative arrays, not the combined display array
    const exportData = {
        originalRecipes: Array.isArray(originalRecipes) ? originalRecipes : [],
        guestRecipes: Array.isArray(guestRecipes) ? guestRecipes : [],
        guests: Array.isArray(guests) ? guests : [],
        exportDate: new Date().toISOString(),
        version: "1.1"
    };

    const dataStr = JSON.stringify(exportData, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const fileName = `peri-peri-prep-data-${new Date().toISOString().split('T')[0]}.json`;

    // Use File System Access API if available
    if (window.showSaveFilePicker) {
        try {
            const handle = await window.showSaveFilePicker({
                suggestedName: fileName,
                types: [{
                    description: 'JSON Files',
                    accept: { 'application/json': ['.json'] },
                }],
            });
            const writable = await handle.createWritable();
            await writable.write(dataBlob);
            await writable.close();
            alert('Data exported successfully!');
            return;
        } catch (error) {
            // If user cancels, or API is not supported, fallback to anchor link method
            console.warn('File System Access API failed, falling back to download link.', error);
        }
    }

    // Fallback for browsers that don't support the API
    const link = document.createElement('a');
    link.href = URL.createObjectURL(dataBlob);
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(link.href);

    alert('Data exported successfully!');
}

// Import data from JSON file
function handleImportData(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const importData = JSON.parse(e.target.result);

            // Confirm with user before overwriting
            const confirmImport = confirm('This will replace all current data. Are you sure you want to continue?');
            if (!confirmImport) return;

            // Support both v1.0 (combined recipes) and v1.1 (separate arrays)
            const hasSeparated = Array.isArray(importData.originalRecipes) || Array.isArray(importData.guestRecipes);
            const hasCombined = Array.isArray(importData.recipes);
            const hasGuests = Array.isArray(importData.guests);

            if (!hasGuests || (!hasSeparated && !hasCombined)) {
                throw new Error('Invalid data format');
            }

            guests = importData.guests || [];

            if (hasSeparated) {
                // New format
                originalRecipes = importData.originalRecipes || [];
                guestRecipes = importData.guestRecipes || [];
            } else {
                // Legacy format: split recipes into original vs guest
                originalRecipes = [];
                guestRecipes = [];
                (importData.recipes || []).forEach(recipe => {
                    if (recipe.guestId || recipe.originalId) {
                        guestRecipes.push(recipe);
                    } else {
                        originalRecipes.push(recipe);
                    }
                });
            }

            // Combine recipes for display and save
            combineRecipesForDisplay();
            saveRecipesToLocalStorage();
            localStorage.setItem('guests', JSON.stringify(guests));

            // Reset UI state
            currentGuestId = null;
            currentRecipeId = null;
            
            // Refresh the UI
            populateGuestDropdown();
            renderRecipeList();
            hideRecipeDetails();
            
            // Reset guest selection
            const guestSelect = document.getElementById('guest-select');
            if (guestSelect) guestSelect.value = '';
            const curGuestEl = document.getElementById('current-guest');
            if (curGuestEl) curGuestEl.classList.add('hidden');
            
            // Show add recipe button since no guest is selected after import
            const addRecipeBtn = document.getElementById('add-recipe-btn');
            if (addRecipeBtn) {
                addRecipeBtn.style.display = 'block';
            }
            
            alert('Data imported successfully!');
            
        } catch (error) {
            alert('Error importing data: ' + error.message);
        }
    };
    
    reader.readAsText(file);
    
    // Reset the file input
    event.target.value = '';
}

// Initialize the app when DOM is loaded
document.addEventListener('DOMContentLoaded', init);

// Build and print a prep list for the current guest in a two-column layout
function handlePrintPrepList() {
    if (!currentGuestId) {
        alert('Please select a guest first!');
        return;
    }
    const guest = guests.find(g => g.id === currentGuestId);
    const guestName = guest ? guest.name : 'Guest';

        const selectedCheckboxes = document.querySelectorAll('#recipe-list .recipe-select-checkbox:checked');
    const selectedRecipeIds = Array.from(selectedCheckboxes).map(cb => cb.dataset.id);

    const guestRecipes = recipes.filter(r => r.guestId === currentGuestId && selectedRecipeIds.includes(String(r.originalId || r.id)));
    if (guestRecipes.length === 0) {
        alert('No recipes assigned to this guest to print.');
        return;
    }

    function scaleAmount(val, multiplier) {
        const num = parseFloat(val);
        if (isNaN(num)) return val || '';
        const scaled = num * (multiplier || 1);
        // Keep simple formatting, avoid trailing .0
        return (Math.round(scaled * 1000) / 1000).toString();
    }

    const sectionsHtml = guestRecipes.map(r => {
        // For guest recipes, there are two ways batch counts can be stored:
        // 1. In r.batchCount[currentGuestId] - when using batch count buttons in recipe detail
        // 2. In r.servings - when saving recipes to guest with custom serving sizes
        let batches = 1; // default
        
        if (r.batchCount && typeof r.batchCount === 'object' && r.batchCount[currentGuestId]) {
            // Batch count stored as object with guest IDs (from batch count buttons)
            batches = r.batchCount[currentGuestId];
        } else if (r.servings && r.servings > 0) {
            // For saved guest recipes, the batch count is stored in the servings property
            batches = r.servings;
        }
        
        // For ingredient scaling, use the batch count as the multiplier
        const totalMultiplier = batches;
        
        const items = (r.ingredients || []).map(ing => {
            const amt = scaleAmount(ing.amount, totalMultiplier);
            const unit = ing.unit || '';
            const name = ing.name || '';
            return `<div class="pl-item"><span class="pl-check"></span><span class="pl-name">${name}</span><span class="pl-amt">${amt}</span><span class="pl-unit">${unit}</span></div>`;
        }).join('');
        
        // Show batches and serving size in the title as "batches X serving size"
        let servingSizeInfo = '';
        if (r.servingSize && r.servingSize > 0) {
            const displayServingSize = r.servingSize;
            const displayTotalServings = batches * displayServingSize;
            servingSizeInfo = ` | ${batches} x ${displayServingSize} = ${displayTotalServings} total servings`;
        }
        const titleInfo = `${r.title} (${batches} batches${servingSizeInfo})`;
            
        return `
        <section class="pl-card">
            <h4 class="pl-title">${titleInfo}</h4>
            ${items}
        </section>`;
    }).join('');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Prep List - ${guestName}</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color:#1f2937; margin:24px; font-size: 16px; }
    .pl-catering-header { font-size: 32px; font-weight: 700; color: #ff6b35; text-align: center; margin-bottom: 8px; }
    .pl-header { font-size: 24px; font-weight: 700; margin-bottom: 16px; }
    .pl-grid { display:grid; grid-template-columns: 1fr 1fr; gap: 24px; }
    .pl-card { border-top: 2px solid #0f766e; padding-top: 12px; }
    .pl-title { color:#0f766e; margin:0 0 8px 0; font-weight:700; font-size: 18px; }
    .pl-item { display:grid; grid-template-columns: 20px 1fr 80px 100px; align-items:center; gap:8px; padding:2px 0; font-size: 16px; }
    .pl-check { display:inline-block; width:14px; height:14px; border:1px solid #64748b; }
    .pl-name { font-size: 16px; }
    .pl-amt { text-align:right; font-size: 16px; }
    .pl-unit { text-align:left; font-size: 16px; }
    @media print {
      .pl-grid { grid-template-columns: 1fr 1fr; }
      .pl-card { page-break-inside: avoid; }
      .no-print { display:none; }
    }
  </style>
</head>
<body>
  <div class="pl-catering-header">Peri Peri Catering</div>
  <div class="pl-header">Prep List — ${guestName}</div>
  <div class="pl-grid">${sectionsHtml}</div>
</body>
</html>`;

    const w = window.open('', 'PRINT', 'height=900,width=1200');
    if (!w) { alert('Pop-up blocked. Please allow pop-ups to print.'); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    // Give the browser a moment to layout before printing
    w.focus();
    setTimeout(() => { w.print(); w.close(); }, 300);
}

// Add or remove editing highlight on recipe list items
function updateEditingHighlight() {
    document.querySelectorAll('#recipe-list li').forEach(li => li.classList.remove('editing'));
    if (isEditing && currentRecipeId) {
        const li = document.querySelector(`#recipe-list li[data-id="${currentRecipeId}"]`);
        if (li) li.classList.add('editing');
    }
}

function handleDeleteGuest() {
    if (!currentGuestId) {
        const guestSelect = document.getElementById('guest-select');
        if (guestSelect) {
            const prev = guestSelect.style.borderColor;
            guestSelect.style.borderColor = '#dc3545';
            setTimeout(() => { guestSelect.style.borderColor = prev || ''; }, 1200);
        }
        alert('Please select a guest to delete.');
        return;
    }
    const guest = guests.find(g => g.id === currentGuestId);
    if (!guest) return;

    const confirmMsg = `Delete guest "${guest.name}"? This will unassign their recipes.`;
    if (!confirm(confirmMsg)) return;

    // Remove guest
    guests = guests.filter(g => g.id !== currentGuestId);
    localStorage.setItem('guests', JSON.stringify(guests));

    // Remove guest-specific recipe copies (instead of unassigning)
    guestRecipes = guestRecipes.filter(r => r.guestId !== currentGuestId);
    combineRecipesForDisplay();
    saveRecipesToLocalStorage();

    // Reset current guest and UI
    currentGuestId = null;
    populateGuestDropdown();
    const guestSelect = document.getElementById('guest-select');
    if (guestSelect) guestSelect.value = '';
    const curGuestEl = document.getElementById('current-guest');
    const curGuestNameEl = document.getElementById('guest-name-display');
    if (curGuestEl) curGuestEl.classList.add('hidden');
    if (curGuestNameEl) curGuestNameEl.textContent = '';

    // Re-render recipe list to reflect checkbox changes
    renderRecipeList();
}

// Handle copy recipe functionality
function handleCopyRecipe() {
    if (!currentRecipeId) {
        alert('Please select a recipe first!');
        return;
    }

    const source = recipes.find(r => r.id === currentRecipeId);
    if (!source) {
        alert('Recipe not found!');
        return;
    }

    // Prepare a deep copy and decide target collection
    const newId = Date.now() + Math.random();
    const baseTitle = source.title || 'Untitled Recipe';
    const newTitle = `${baseTitle} (Copy)`;

    // Deep-copy arrays to avoid mutations linking back to source
    const clonedIngredients = (source.ingredients || []).map(ing => ({ ...ing }));
    const clonedInstructions = (source.instructions || []).slice();

    let newRecipeCopy;
    if (source.guestId || currentGuestId) {
        // Create a guest recipe copy
        const guestId = source.guestId || currentGuestId;
        const originalId = source.originalId || source.id;

        newRecipeCopy = {
            ...source,
            id: newId,
            title: newTitle,
            guestId,
            originalId,
            ingredients: clonedIngredients,
            instructions: clonedInstructions
        };

        guestRecipes.push(newRecipeCopy);
    } else {
        // Create an original recipe copy
        newRecipeCopy = {
            ...source,
            id: newId,
            title: newTitle,
            ingredients: clonedIngredients,
            instructions: clonedInstructions
        };

        // Ensure flags are not accidentally carried into an original copy
        delete newRecipeCopy.guestId;
        delete newRecipeCopy.originalId;

        originalRecipes.push(newRecipeCopy);
    }

    // Persist and refresh UI
    saveRecipesToLocalStorage();
    combineRecipesForDisplay();
    renderRecipeList();

    // Select the newly created copy in the UI
    currentRecipeId = newRecipeCopy.id;
    selectRecipe(newRecipeCopy.id);

    // Success feedback on the button
    const copyBtn = document.getElementById('copy-recipe-btn');
    if (copyBtn) {
        const originalHTML = copyBtn.innerHTML;
        copyBtn.innerHTML = '<i class="fas fa-check"></i>';
        copyBtn.style.color = '#28a745';
        setTimeout(() => {
            copyBtn.innerHTML = originalHTML;
            copyBtn.style.color = '';
        }, 2000);
    }
}
