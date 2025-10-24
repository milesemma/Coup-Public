const socket = io('http://localhost:3000');
let host_lobby_id = 0;
let player_cards = [];
let alive = true;
const card_mapping = {
    0 : "images/contessa.png",
    1 : "images/duke.png",
    2 : "images/assassin.png",
    3 : "images/captain.png",
    4 : "images/ambassador.png"
}

function createLobby() {
    const username = document.getElementById('username').value;
    socket.emit('createLobby', username);
}

function joinLobby() {
    const username = document.getElementById('username').value;
    const lobbyId = document.getElementById('lobbyId').value.trim();
    socket.emit('joinLobby', ({username, lobbyId}));
}

function startGame() {
    socket.emit('startGame', host_lobby_id);
}

function backToMenu() {
    document.getElementById('victoryScreen').style.display = 'none';
    window.location.href = "http://localhost:3000"; // Deployment: "/"
    socket.emit('backToMenu', host_lobby_id);
}

function backToLobby() {
    document.getElementById('victoryScreen').style.display = 'none';
    document.getElementById('menu').style.display = 'block';
}

function disableButtons() {
    // Hides the action buttons so player can only select one action.
    // Should be called after action is selected
    document.getElementById('action-buttons').style.display = "none";
}

// Reveals Action Buttons if player made a invalid move
function enableButtons() { 
    document.getElementById('action-buttons').style.display = "block";
}

// prompts the player to select a player to use an action on
function selectPlayer(action) {
    const oppTable = document.getElementById("opponentTable");
    const rows = oppTable.getElementsByTagName('tr');
    let selectedOpp = null;

    document.getElementById('oppHeading').textContent = "Select an Opponent";

    clickHandler = (row) => {
        selectedOpp = row.firstChild.textContent;
        document.getElementById('oppHeading').textContent = "Opponents";
        disableButtons();

        for (let row of rows) {
            row.onclick = null;
        }
        switch(action) {
            case 'coup':
                socket.emit('coup', ({id: host_lobby_id, username: selectedOpp}));
                break;
            case 'assassin':
                socket.emit('assassin', ({id: host_lobby_id, username: selectedOpp}));
                break;
            case 'captain':
                socket.emit('captain', ({id: host_lobby_id, username: selectedOpp}));
                break;
        }
    }

    for (let row of rows) {
        row.onclick = () => clickHandler(row);
    }
}

socket.on('hideButtons', () => { // prompts the client to hide challenge/block/pass
    document.getElementById("block").style.display = 'none';
    document.getElementById("block2").style.display = 'none';
    document.getElementById("pass").style.display = 'none';
    document.getElementById("challenge").style.display = 'none';
})

socket.on('enableButtons', () => {enableButtons();});

socket.on('enableStart', () => {
    document.getElementById('startButton').style.display = 'block';
})

socket.on('updateTable', (players) => {
    const lobbyTable = document.getElementById("ptable");
    const oppTable = document.getElementById("opponentTable");
    lobbyTable.innerHTML = "";
    oppTable.innerHTML = "";

    players.forEach(player => {
        if (lobbyTable) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.textContent = player.username;
            row.appendChild(cell);
            lobbyTable.appendChild(row);
        }
        if (oppTable) {
            row2 = document.createElement("tr");

            const cell2 = document.createElement("td");
            cell2.textContent = player.username;
            row2.appendChild(cell2);

            row2.addEventListener('mouseover', () => {
                const playerInfo = document.getElementById('playerInfo');
                const playerCoins = document.getElementById('playerCoins');
                const card1 = document.getElementById('knownCard1');
                const card2 = document.getElementById('knownCard2');

                playerInfo.style.display = "block";
                playerCoins.textContent = `Coins: ${player.coins}`;

                if (player.revealedCards.length === 2) {
                    card1.src = card_mapping[player.revealedCards[0]];
                    card2.src = card_mapping[player.revealedCards[1]];
                } else if (player.revealedCards.length === 1) {
                    card1.src = card_mapping[player.revealedCards[0]];
                } else {
                    card1.src = "";
                    card2.src = "";
                }
            })

            row2.addEventListener('mouseout', () => {
                const playerInfo = document.getElementById('playerInfo');
                playerInfo.style.display = "none";
            })

            oppTable.appendChild(row2);
        }
    }); 
}) 

socket.on('updateCoins', (coins) => {
    const coins_display = document.getElementById("coins");
    coins_display.textContent = `Coins: ${coins}`;
})

socket.on('updateCards', ({player, replacedCard, removedCard}) => {
    const card1 = document.getElementById('card1');
    const card2 = document.getElementById('card2');

    if (socket.id === player.socketId) {
        if (player.cards.length === 2) {
            player_cards = player.cards;
            card1.src = card_mapping[player.cards[0]];
            card2.src = card_mapping[player.cards[1]];

        } else if (player.cards.length == 1) {
            if (removedCard !== -1) {player_cards[player_cards.indexOf(removedCard)] = -1}

            if (replacedCard !== -1) {
                const replaced_idx = player_cards.indexOf(replacedCard);
                player_cards[replaced_idx] = player.cards[0];

                if (replaced_idx === 0) {
                    card1.src = card_mapping[player_cards[replaced_idx]];
                } else {
                    card2.src = card_mapping[player_cards[replaced_idx]];
                }
            }

            if (player_cards[0] === -1) {
                card1.style.opacity = 0.3;
            } else {
                card2.style.opacity = 0.3;
            }

        } else {
            player_cards = [];
            card1.style.opacity = 0.3;
            card2.style.opacity = 0.3;
        }
    }
})

// prompts other players to block/challenge a blockable/challengable action
socket.on('promptBlock', ({curr_player, action, msg}) => {
    desc = document.getElementById("action_desc")
    challenge = document.getElementById("challenge");
    block = document.getElementById("block");
    pass = document.getElementById("pass");
    desc.textContent = msg;

    switch (action) {
        case 1: // Foreign Aid
            if (socket.id !== curr_player.socketId && alive) {
                block.style.display = 'block';
                pass.style.display = 'block';
                
                block.onclick = () => socket.emit('blocked', ({id: host_lobby_id, blocking_player_id: socket.id, action: 'aid'}));
                pass.onclick = () => socket.emit('passed', ({id: host_lobby_id, action: 'aid'}));
            }
            break;

        case 2: // Duke
            if (socket.id !== curr_player.socketId && alive) {
                challenge.style.display = 'block';
                pass.style.display = 'block';

                challenge.onclick = () => socket.emit('challenged', ({id: host_lobby_id, challenger_id: socket.id, action: 'duke'}));
                pass.onclick = () => socket.emit('passed', ({id: host_lobby_id, action: 'duke'}))
            }
            break;
        case 3: // Assassin
            if (socket.id !== curr_player.socketId && alive) {
                challenge.style.display = 'block';
                pass.style.display = 'block';

                challenge.onclick = () => socket.emit('challenged', ({id: host_lobby_id, challenger_id: socket.id, action: 'assassin'}));
                pass.onclick = () => socket.emit('passed', ({id: host_lobby_id, action: 'assassin'}))

                if (socket.id === curr_player.conflict.victim.socketId) {
                    block.textContent = 'Claim Contessa'
                    block.style.display = 'block';
                    block.onclick = () => socket.emit('blocked', ({id: host_lobby_id, blocking_player_id: socket.id, action: 'assassin'}));
                }
            }
            break;
        case 4: // Captain
            const block2 = document.getElementById('block2');

            if (socket.id !== curr_player.socketId && alive) {
                challenge.style.display = 'block';
                pass.style.display = 'block';

                challenge.onclick = () => socket.emit('challenged', ({id: host_lobby_id, challenger_id: socket.id, action: 'captain'}));
                pass.onclick = () => socket.emit('passed', ({id: host_lobby_id, action: 'captain'}))

                if (socket.id === curr_player.conflict.victim.socketId) {
                    block.textContent = 'Claim Ambassador'
                    block2.textContent = 'Claim Captain'
                    block.style.display = 'block';
                    block2.style.display = 'block';

                    block.onclick = () => socket.emit('blocked', ({id: host_lobby_id, blocking_player_id: socket.id, action: 'captain-1'}));
                    block2.onclick = () => socket.emit('blocked', ({id: host_lobby_id, blocking_player_id: socket.id, action: 'captain-2'}));
                }
            }   
            break;
        case 5:
            if (socket.id !== curr_player.socketId && alive) {
                challenge.style.display = 'block';
                pass.style.display = 'block';
                
                challenge.onclick = () => socket.emit('challenged', ({id: host_lobby_id, blocking_player_id: socket.id, action: 'ambassador'}));
                pass.onclick = () => socket.emit('passed', ({id: host_lobby_id, action: 'ambassador'}));
            }
            break;
    }
})

socket.on('chooseCards', ({cards, deck_cards}) => {
    const cardOptions = document.getElementById("cardOptions");
    const choice1 = document.getElementById("choice1");
    const choice2 = document.getElementById("choice2");
    const choice3 = document.getElementById("choice3");
    const choice4 = document.getElementById("choice4");
    const card1 = document.getElementById("card1");
    const card2 = document.getElementById("card2");
    const chosenCards = [];

    cardOptions.style.display = 'block';

    if (player_cards[0] !== -1) {
        card1.src = "";
        choice3.src = card_mapping[player_cards[0]];
        addCard(choice3, cards[0]);
    }
    if (player_cards[1] !== -1) {
        card2.src = "";
        choice4.src = card_mapping[player_cards[1]]; 
        addCard(choice4, cards[1]);
    }

    choice1.src = card_mapping[deck_cards[0]];
    choice2.src = card_mapping[deck_cards[1]];
    addCard(choice1, deck_cards[0]);
    addCard(choice2, deck_cards[1]);

    function addCard(choice, card) {
        choice.addEventListener('click', () => {
            chosenCards.push(card);
            choice.style.opacity = 0.3;

            if (chosenCards.length === 1) {
                if (player_cards[0] !== -1) {
                    card1.src = card_mapping[card];
                    player_cards[0] = card;
                } else {
                    card2.src = card_mapping[card];
                    player_cards[1] = card;
                }
            } else if (chosenCards.length === 2) {
                card2.src = card_mapping[card];
                player_cards[1] = card;
            }

            if (chosenCards.length === cards.length) {
                cardOptions.style.display = 'none';
                socket.emit('cardsChosen', ({id: host_lobby_id, chosenCards}));

                [choice1, choice2, choice3, choice4].forEach(choice => {
                    if (choice) {
                        choice.style.opacity = 1;
                        choice.src = "";
                    }
                });
            }
        }, {once:true})
    }
})

socket.on('blockResponse', ({blocked_player, msg}) => {
    desc = document.getElementById('action_desc');
    challenge = document.getElementById('challenge');
    pass = document.getElementById('pass');

    desc.textContent = msg;

    if (socket.id === blocked_player.socketId) {
        challenge.style.display = 'block';
        pass.style.display = 'block';
        challenge.onclick = () => socket.emit('resolveBlock', ({id: host_lobby_id, passed: false}))
        pass.onclick = () => socket.emit('resolveBlock', ({id: host_lobby_id, passed: true}))
    }
})

// Updates the notification screen at the top right with a message;
// Used for unblockable actions and notifying players of actions
socket.on('updateNotify', (msg) => {
    challenge = document.getElementById('challenge').style.display = 'none';
    pass = document.getElementById('pass').style.display = 'none';
    block = document.getElementById("block").style.display = 'none';

    desc = document.getElementById('action_desc');
    desc.textContent = msg;
})

socket.on('showPlayingPlayer', (player) => { // Updates the block screen to notify new player turn
    currTurn = document.getElementById("turn_indicator");
    desc = document.getElementById("action_desc");
    currTurn.textContent = `Playing: ${player.username}`;
    desc.textContent = `${player.username} is thinking...`;

    if (socket.id === player.socketId) {
        enableButtons();
    }
})

socket.on('lobbyCreated', (lobbyId) => {
    const menu = document.getElementById("menu");
    const element = document.getElementById("status");
    const initLobby = document.getElementById("initLobby");
    const lobbyMenu = document.getElementById("lobbyMenu");
    host_lobby_id = lobbyId;

    menu.style.height = '460px';
    element.textContent = `Lobby Code: ${lobbyId}`;
    initLobby.style.display = 'none';
    lobbyMenu.style.display = 'block';
})

socket.on('gameStarted', (cards) => { // Hides the lobby menu and replaces with game menu, displays cards
    const menu = document.getElementById("menu");
    const coins = document.getElementById('coins');
    const gameMenu = document.getElementById("gameMenu");
    const card1 = document.getElementById("card1");
    const card2 = document.getElementById("card2");

    document.getElementById('victoryScreen').style.display = 'none';
    gameMenu.style.display = 'block';
    menu.style.display = 'none';
    player_cards = cards;
    coins.textContent = "Coins: 2"

    card1.src = card_mapping[cards[0]];
    card2.src = card_mapping[cards[1]];
    card1.style.opacity = 1;
    card2.style.opacity = 1;
})

socket.on('lobbyJoined', (lobbyId) => {
    const menu = document.getElementById("menu");
    const element = document.getElementById("status");
    const initJoin = document.getElementById("initJoin");
    const lobbyMenu = document.getElementById("lobbyMenu");
    host_lobby_id = lobbyId;

    menu.style.height = '460px';
    element.textContent = `Lobby Code: ${lobbyId}`;
    initJoin.style.display = 'none';
    lobbyMenu.style.display = 'block';
})

socket.on('playerDown', (player) => {
    const coins = document.getElementById('coins');
    alive = false;

    if (socket.id === player.socketId) {
        coins.textContent = "Game Over!";
    }
})

socket.on('gameOver', (winner) => {
    document.getElementById('gameMenu').style.display = 'none';
    document.getElementById('victoryScreen').style.display = 'block';
    document.getElementById('winner').textContent = `${winner} won!`

    socket.emit('resetLobby', host_lobby_id);
    alive = true;
    player_cards = [];
})

socket.on('error', (msg) => {
    alert(msg)
})

// Actions
function income() {
    disableButtons();
    socket.emit('income', host_lobby_id);
}
function aid() {
    disableButtons();
    socket.emit('aid', host_lobby_id);
}
function coup() {
    selectPlayer('coup');
}
function duke() {
    disableButtons();
    socket.emit('duke', host_lobby_id);
}
function assassin() {
    selectPlayer('assassin');
}
function captain() {
    selectPlayer('captain');
}
function ambassador() {
    disableButtons();
    socket.emit('ambassador', host_lobby_id);
}