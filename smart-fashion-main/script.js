const HEART = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.2-9.3C1.7 8.2 3.4 5 6.6 5c2 0 3.5 1.1 5.4 3.2C13.9 6.1 15.4 5 17.4 5c3.2 0 4.9 3.2 3.8 6.2-1.7 4.7-9.2 9.3-9.2 9.3z"/></svg>';

// פונקציה להפוך את אות ראשונה לגדולה
function capitalizeType(type) {
    const types = {
        'top': 'Shirts',
        'bottom': 'Pants and skirts',
        'dress': 'Dresses',
        'outer': 'Coats'
    };
    return types[type] || type;
}

function isFavorite(itemId) {
    return getFavorites().some(fav => String(fav.id) === String(itemId));
}

// ------------------------------------------------
// לוגיקת חיפוש
// ------------------------------------------------

async function handleSearch(e) {
    if (e) e.preventDefault(); 

    const params = new URLSearchParams({
        season: document.getElementById("season").value,
        event_type: document.getElementById("event_type").value,
        weather_type: document.getElementById("weather_type").value,
        color: document.getElementById("color").value,
    });

    const res = await fetch("/api/search?" + params.toString());
    const data = await res.json();

    const container = document.getElementById("results");
    container.innerHTML = "";
    
    document.querySelector('.filters').style.display = 'flex'; 
    document.getElementById("favorites-count").textContent = getFavorites().length;

    if (data.length === 0) {
        container.innerHTML = "<p>No items found.</p>";
        return;
    }

    let grouped = {};
    data.forEach(item => {
        if (!grouped[item.type]) grouped[item.type] = [];
        grouped[item.type].push(item);
    });

    for (const type in grouped) {
        const div = document.createElement("div");
        div.className = "type-group";

        let html = `<h2>${capitalizeType(type)}</h2><div class="items-grid">`;
        
        grouped[type].forEach(g => {
            // בדף הבית הכפתור תמיד יהיה במצב "הוספה" מבחינה עיצובית, אך יגיב חכם אם כבר קיים
            html += `
                <div class="item-card" data-id="${g.id}" data-item='${JSON.stringify(g)}'>
                    <img src="${g.image_url}" alt="${g.name}" />
                    <h3>${g.name}</h3>
                    <p class="details">
                        <span>${g.color}</span><span>${g.season}</span><span>${g.event_type}</span>
                    </p>
                    <button 
                        class="favorite-toggle-btn add ${isFavorite(g.id) ? 'is-fav' : ''}" 
                        data-id="${g.id}">
                        ${isFavorite(g.id) ? 'In Favorites' : 'Add to Favorites'}
                    </button>
                </div>
            `;
        });
        
        html += "</div>";
        div.innerHTML = html;
        container.appendChild(div);
    }
}

// ------------------------------------------------
// לוגיקת מועדפים (Favorites)
// ------------------------------------------------

function getFavorites() {
    const favs = localStorage.getItem('favorites');
    return favs ? JSON.parse(favs) : [];
}

function saveFavorites(favorites) {
    localStorage.setItem('favorites', JSON.stringify(favorites));
    document.getElementById("favorites-count").textContent = favorites.length;
}

function addToFavorites(itemData) {
    const favorites = getFavorites();
    if (!favorites.some(fav => String(fav.id) === String(itemData.id))) {
        favorites.push(itemData);
        saveFavorites(favorites);
    }
}

function removeFromFavorites(itemId) {
    let favorites = getFavorites();
    favorites = favorites.filter(item => String(item.id) !== String(itemId));
    saveFavorites(favorites);
}

function displayFavorites() {
    const favorites = getFavorites();
    const container = document.getElementById('results');
    
    document.querySelector('.filters').style.display = 'none';
    container.innerHTML = '<h2>My Favorites</h2>'; 

    if (favorites.length === 0) {
        container.innerHTML += '<p>No items in your favorites yet.</p>';
        return;
    }

    let html = '<div class="items-grid">';
    favorites.forEach(g => {
        html += `
            <div class="item-card" data-id="${g.id}">
                <img src="${g.image_url}" alt="${g.name}" />
                <h3>${g.name}</h3>
                <p class="details">
                    <span>${g.color}</span><span>${g.season}</span><span>${g.event_type}</span>
                </p>
                <button class="favorite-toggle-btn remove" data-id="${g.id}">
                    Remove
                </button>
            </div>
        `;
    });
    html += '</div>';
    container.innerHTML += html;
}

// ------------------------------------------------
// לוגיקת משתמש (User Auth)
// ------------------------------------------------

function updateHeaderForUser(username = null) {
    const loginBtn = document.getElementById('show-login-modal-btn');
    const usernameSpan = document.getElementById('logged-in-username');
    const logoutBtn = document.getElementById('logout-btn');

    if (username) {
        loginBtn.style.display = 'none';
        usernameSpan.textContent = `שלום, ${username}`;
        usernameSpan.style.display = 'inline';
        logoutBtn.style.display = 'inline';
        document.getElementById('login-modal').style.display = 'none'; 
    } else {
        loginBtn.style.display = 'inline';
        usernameSpan.style.display = 'none';
        logoutBtn.style.display = 'none';
    }
}

function handleLogout(e) {
    if (e) e.preventDefault();
    localStorage.removeItem('loggedInUser');
    updateHeaderForUser(null);
    alert('התנתקת בהצלחה.');
}

async function handleRegister(e) {
    e.preventDefault();
    const username = document.getElementById('reg-username').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;
    const gender = document.getElementById('reg-gender').value;

    const res = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `username=${encodeURIComponent(username)}&email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&gender=${encodeURIComponent(gender)}`
    });

    const data = await res.json();
    if (res.ok) {
        localStorage.setItem('loggedInUser', data.username);
        updateHeaderForUser(data.username);
        alert('ההרשמה וההתחברות הצליחו!');
    } else {
        alert("שגיאת הרשמה: " + data.error);
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('log-email').value;
    const password = document.getElementById('log-password').value;

    const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}`
    });

    const data = await res.json();
    if (res.ok) {
        localStorage.setItem('loggedInUser', data.username);
        updateHeaderForUser(data.username);
        alert('התחברת בהצלחה!');
    } else {
        alert("שגיאת התחברות: " + data.error);
    }
}

// ------------------------------------------------
// לוגיקת העלאה (Upload)
// ------------------------------------------------
async function handleUpload(e) {
    e.preventDefault();
    const form = document.getElementById('upload-form');
    const imageInput = document.getElementById('upload-image');
    const file = imageInput.files[0];
    
    if (!file) {
        alert("Please select an image file.");
        return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);

    reader.onload = async function () {
        const base64Image = reader.result;
        const itemData = {
            name: document.getElementById('upload-name').value,
            type: document.getElementById('upload-type').value,
            color: document.getElementById('upload-color').value,
            season: document.getElementById('upload-season').value,
            event_type: document.getElementById('upload-event').value,
            weather_type: document.getElementById('upload-weather').value,
            image_url: base64Image 
        };

        try {
            const res = await fetch("/api/upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(itemData) 
            });

            const data = await res.json();
            if (res.ok) {
                alert('הפריט הועלה בהצלחה!');
                document.getElementById('upload-item-modal').style.display = 'none';
                form.reset();
                handleSearch();
            } else {
                alert("שגיאת העלאה: " + data.error);
            }
        } catch (error) {
            alert("העלאה נכשלה.");
        }
    };
}

// ------------------------------------------------
// אתחול ואירועים (DOM Ready)
// ------------------------------------------------
document.addEventListener('DOMContentLoaded', function() {
    
    updateHeaderForUser(localStorage.getItem('loggedInUser'));
    handleSearch();
    
    // Modals Logic
    const loginModal = document.getElementById('login-modal');
    const uploadModal = document.getElementById('upload-item-modal');

    document.getElementById('show-login-modal-btn').onclick = () => loginModal.style.display = "block";
    document.getElementById('show-upload-modal-btn').onclick = () => uploadModal.style.display = "block";
    document.querySelector('.close-btn').onclick = () => loginModal.style.display = "none";
    document.querySelector('.upload-close').onclick = () => uploadModal.style.display = "none";

    window.onclick = (event) => {
        if (event.target == loginModal) loginModal.style.display = "none";
        if (event.target == uploadModal) uploadModal.style.display = "none";
    }

    // Forms
    document.getElementById('register-form').onsubmit = handleRegister;
    document.getElementById('login-form').onsubmit = handleLogin;
    document.getElementById('logout-btn').onclick = handleLogout;
    document.getElementById('upload-form').onsubmit = handleUpload;
    document.getElementById('filterForm').onsubmit = handleSearch;
    document.getElementById('show-favorites-btn').onclick = displayFavorites;
    document.getElementById('home-link').onclick = handleSearch;

    // 🔹 תיקון מרכזי: לוגיקת כפתור המועדפים 🔹
    document.getElementById('results').addEventListener('click', function(e) {
        if (e.target.classList.contains('favorite-toggle-btn')) {
            const itemId = e.target.dataset.id;
            
            // אם אנחנו בדף המועדפים (כפתור Remove)
            if (e.target.classList.contains('remove')) {
                removeFromFavorites(itemId);
                displayFavorites(); // רענון דף מועדפים
            } 
            // אם אנחנו בדף הבית (כפתור Add)
            else {
                const itemCard = e.target.closest('.item-card');
                const itemData = JSON.parse(itemCard.dataset.item);
                
                if (!isFavorite(itemId)) {
                    addToFavorites(itemData);
                    alert('Added to favorites');
                } else {
                    alert('Item is already in favorites');
                }
                handleSearch(); // רענון המונה והטקסט
            }
        }
    });
});

// Weather Logic (OpenMeteo)
document.addEventListener("DOMContentLoaded", () => {
    const lat = 32.0853, lon = 34.7818;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;

    fetch(url).then(res => res.json()).then(data => {
        const temp = data.current_weather.temperature;
        const code = data.current_weather.weathercode;
        document.getElementById("weather-temp").textContent = `${temp}°C`;

        let icon = "⛅", text = "Nice", value = "nice";
        if ([51, 53, 55, 61, 63, 80, 81].includes(code)) { icon = "🌧️"; text = "Rainy"; value = "rainy"; }
        else if (temp >= 28) { icon = "☀️"; text = "Hot"; value = "hot"; }
        else if (temp <= 15) { icon = "❄️"; text = "Cold"; value = "cold"; }

        document.getElementById("weather-icon").textContent = icon;
        document.getElementById("weather-text").textContent = text;
        document.getElementById("weather_type").value = value;
    }).catch(console.error);
});