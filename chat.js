import { push, onValue, query, limitToLast, remove, ref } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { messagesRef, database } from './firebase-config.js';
import { state } from './state.js';
import * as UI from './ui.js';
import { isMessageRelevant, isMessageExpired, fileToBase64 } from './utils.js';

export function displayRelevantMessages() {
  UI.clearMessages();
  
  // Create a map to identify the last message for each PA to handle blinking logic
  const lastMsgIds = new Set();
  
  if (['supervisao_civil', 'supervisao_militar', 'supervisao_cobom'].includes(state.currentUser.role)) {
    const lastMsgByPA = {};
    state.messagesHistory.forEach(msg => {
      if (!isMessageRelevant(msg)) return;
      const otherPA = msg.from === state.currentUser.pa ? msg.target : msg.from;
      if (otherPA && otherPA !== 'all') {
        lastMsgByPA[otherPA] = msg.id;
      }
    });
    Object.values(lastMsgByPA).forEach(id => lastMsgIds.add(id));
  }

  state.messagesHistory.forEach((message) => {
    if (isMessageRelevant(message)) {
      // Determine if message should blink (is pending and is the last one)
      const isPending = state.pendingPAs && state.pendingPAs.has(message.from) && lastMsgIds.has(message.id);

      // Filter logic for Supervisors in specific chat mode
      if (state.chatFilter) {
        const isFromFilter = message.from === state.chatFilter;
        const isToFilter = message.target === state.chatFilter;
        
        if (isFromFilter || isToFilter) {
          UI.displayMessage(message, isPending);
        }
      } else {
        // Show all
        UI.displayMessage(message, isPending);
      }
    }
  });
}

let soundAlertTimeout = null;
const alertAudio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZizcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUAKFF606+uoVRQKRp/g8r5sIQUrgs/y2Yk3CBlou+3nnk0QDFC34/C2YxwGOJLX8st5KgUkeMjw3ZBBChRetenrqFYUCkaezPK+bCEFLIHO8tmJNwgZaLvt555NEAxQp+PwtmMcBjiS1/LLeSoFJHfI8N2RQAoUXrTp66hWFApGns/yvmwhBSyBzvLZiTcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUEKFF606+uoVhQKRp7P8r5sIQUrgs/y2Yk3CBlou+3nnk0QDFC34/C2YxwGOJLX8st5KgUkd8fw3ZFBChRetenrqFYUCkaez/K+bCEFLIHO8tmJNwgZaLvt555NEAxQp+PwtmMcBjiS1/LLeSoFJHfH8N2RQQoUXrTp66hWFApGns/yvmwhBSyBzvLZiTcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUEKFF606+uoVhQKRp7P8r5sIQUrgs/y2Yk3CBlou+3nnk0QDFC34/C2YxwGOJLX8st5KgUkd8fw3ZFBChRetenrqFYUCkaez/K+bCEFLIHO8tmJNwgZaLvt555NEAxQp+PwtmMcBjiS1/LLeSoFJHfH8N2RQQoUXrTp66hWFApGns/yvmwhBSyBzvLZiTcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUEKFF606+uoVhQKRp7P8r5sIQUrgs/y2Yk3CBlou+3nnk0QDFC34/C2YxwGOJLX8st5KgUkd8fw3ZFBChRetenrqFYUCkaez/K+bCEFLIHO8tmJNwgZaLvt555NEAxQp+PwtmMcBjiS1/LLeSoFJHfH8N2RQQoUXrTp66hWFApGns/yvmwhBSyBzvLZiTcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUEKFF606+uoVhQKRp7P8r5sIQUrgs/y2Yk3CBlou+3nnk0QDFC34/C2YxwGOJLX8st5KgUkd8fw3ZFBChRetenrqFYUCkaez/K+bCEFLIHO8tmJNwgZaLvt555NEAxQp+PwtmMcBjiS1/LLeSoFJHfH8N2RQQoUXrTp66hWFApGns/yvmwhBSyBzvLZiTcIGWi77eeeTRAMUKfj8LZjHAY4ktfyy3kqBSR3x/DdkUEKFF606+uoVhQKRp7P8r5sIQUrgs/y');

export function setupFirebaseListener() {
  if (state.messagesUnsubscribe) state.messagesUnsubscribe();

  const messagesQuery = query(messagesRef, limitToLast(100));
  
  state.messagesUnsubscribe = onValue(messagesQuery, (snapshot) => {
    if (!state.currentUser) return;
    
    const messages = [];
    snapshot.forEach((childSnapshot) => {
      messages.push({
        id: childSnapshot.key,
        ...childSnapshot.val()
      });
    });
    
    const validMessages = messages.filter(msg => !isMessageExpired(msg.timestamp));
    const previousHistoryLength = state.messagesHistory.length;
    state.messagesHistory = validMessages;

    // Update Conversation Queue (Supervisors only)
    if (['supervisao_civil', 'supervisao_militar', 'supervisao_cobom'].includes(state.currentUser.role)) {
       const activePAs = new Set();
       const pendingPAs = new Set();
       const lastMessageByPA = {};
       const activityByPA = {};

       validMessages.forEach(msg => {
         // Determine the "other" party
         if (isMessageRelevant(msg)) {
            let pa = null;
            if (msg.from !== state.currentUser.pa) {
              pa = msg.from;
            } else if (msg.target && msg.target !== 'all' && msg.target !== state.currentUser.pa) {
              pa = msg.target;
            }
            
            if (pa) {
              activePAs.add(pa);
              lastMessageByPA[pa] = msg; // Messages are chronological, so last one stays
              activityByPA[pa] = msg.timestamp; // Track latest activity
            }
         }
       });

       // Clean up conversations with no activity in the last hour
       const oneHourAgo = Date.now() - (60 * 60 * 1000);
       const conversationsToRemove = [];
       
       activePAs.forEach(pa => {
         const lastMsg = lastMessageByPA[pa];
         const lastActivity = new Date(activityByPA[pa]).getTime();
         
         // If last message is FROM the user, it is unanswered/pending
         if (lastMsg && lastMsg.from === pa) {
           pendingPAs.add(pa);
         } else if (lastActivity < oneHourAgo) {
           // Remove inactive answered conversations after 1 hour
           conversationsToRemove.push(pa);
         }
       });

       conversationsToRemove.forEach(pa => activePAs.delete(pa));

       state.conversations = activePAs;
       state.pendingPAs = pendingPAs;
       state.conversationActivity = activityByPA;
       UI.updateConversationQueue();
    }

    // Refresh Display
    displayRelevantMessages();
    
    // Notifications for new messages
    if (!state.isFirstLoad && validMessages.length > previousHistoryLength) {
       const recentMessage = validMessages[validMessages.length - 1];
       // If valid, relevant, and not from me
       if (recentMessage && 
           recentMessage.from !== state.currentUser.pa && 
           isMessageRelevant(recentMessage)) {
           
           UI.showChatOverlay();
           
           // Show browser notification if tab is in background or unread messages exist
           const hasUnreadMessages = !state.expandedMessages.has(recentMessage.id);
           
           if ((document.hidden || hasUnreadMessages) && 'Notification' in window && Notification.permission === 'granted') {
             new Notification('Nova mensagem', {
               body: 'Você recebeu uma nova mensagem no chat',
               icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="%2310b981"/></svg>',
               tag: 'chat-message'
             });
           }
           
           // Sound alert for supervisors
           if (['supervisao_civil', 'supervisao_militar', 'supervisao_cobom'].includes(state.currentUser.role) && state.soundAlertEnabled) {
             if (soundAlertTimeout) clearTimeout(soundAlertTimeout);
             
             soundAlertTimeout = setTimeout(() => {
               alertAudio.play().catch(err => console.log('Audio play failed:', err));
             }, state.soundAlertDelay * 1000);
           }
       }
    }
    state.isFirstLoad = false;
  });
}

export async function cleanupExpiredMessages() {
  if (!state.messagesHistory || state.messagesHistory.length === 0) return;
  
  const expiredMessages = state.messagesHistory.filter(msg => isMessageExpired(msg.timestamp));
  
  for (const msg of expiredMessages) {
    if (msg.id && !msg.id.startsWith('temp_')) {
      try {
        await remove(ref(database, `messages/${msg.id}`));
        console.log(`Deleted expired message: ${msg.id}`);
      } catch (err) {
        console.error(`Failed to delete message ${msg.id}:`, err);
      }
    }
  }
}

export async function sendMessage(text, imageFile, targetOverride = null) {
  let imageData = null;

  if (imageFile) {
    imageData = await fileToBase64(imageFile);
  }

  if (!text && !imageData) return;

  const messageData = {
    from: state.currentUser.pa,
    fromName: state.currentUser.name.toUpperCase(),
    fromRole: state.currentUser.role,
    text: text || "",
    image: imageData,
  };

  // Supervisor target logic
  if (["supervisao_civil", "supervisao_militar", "supervisao_cobom"].includes(state.currentUser.role)) {
    if (targetOverride) {
      messageData.target = targetOverride;
    } else {
      if (!UI.elements.targetSelect.value) {
        alert("Selecione um destinatário.");
        return;
      }
      messageData.target = UI.elements.targetSelect.value;
    }
    
    if (messageData.target !== 'all' && messageData.target !== 'broadcast_atendentes' && state.activeUsers[messageData.target]) {
      messageData.targetName = state.activeUsers[messageData.target].name.toUpperCase();
    }
  } else if (state.currentUser.role === "atendente" || state.currentUser.role === "atendente_cobom") {
    messageData.supervisorType = UI.elements.supervisorTypeSelect.value;
  }

  // Temp display
  const messageWithId = {
    ...messageData,
    id: `temp_${Date.now()}`,
    timestamp: new Date().toISOString()
  };
  
  UI.displayMessage(messageWithId);
  state.messagesHistory.push(messageWithId);
  
  try {
    const msgToSend = {
      ...messageData,
      timestamp: new Date().toISOString()
    };
    await push(messagesRef, msgToSend);
    console.log("Mensagem enviada");
  } catch (err) {
    console.error("Falha ao enviar mensagem:", err);
    alert("Erro ao enviar mensagem.");
  }
}