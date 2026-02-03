import { get, ref } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { database } from './firebase-config.js';
import { state, setSelectedRole, SUPERVISOR_PASSWORDS } from './state.js';
import * as UI from './ui.js';
import * as Auth from './auth.js';
import * as Chat from './chat.js';

// Init UI
UI.showChatOverlay();

// Event Listeners

UI.elements.userRoleSelect.addEventListener("change", (e) => {
  const role = e.target.value;
  setSelectedRole(role);
  
  if (role) {
    UI.elements.paSection.classList.remove("hidden");
    UI.populatePASelect(role);
    UI.elements.detailsSection.classList.remove("hidden");

    if (role === "supervisao_civil") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERCIV";
    } else if (role === "supervisao_militar") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERMIL";
    } else if (role === "supervisao_cobom") {
      UI.elements.supervisorPasswordSection.classList.remove("hidden");
      UI.elements.passwordHint.textContent = "Senha: SUPERCOBOM";
    } else {
      UI.elements.supervisorPasswordSection.classList.add("hidden");
      UI.elements.passwordHint.textContent = "";
    }
  }
});

UI.elements.startChatBtn.addEventListener("click", async () => {
  const name = UI.elements.userNameInput.value.trim();
  const pa = UI.elements.userPAInput.value.trim();

  if (!state.selectedRole) {
    alert("Por favor, selecione um perfil.");
    return;
  }

  if (!pa) {
    alert("Por favor, digite seu P.A.");
    return;
  }

  if (!name) {
    alert("Por favor, digite seu nome.");
    return;
  }

  // Check if PA is already in use
  try {
    const userSnapshot = await get(ref(database, `users/${pa}`));
    if (userSnapshot.exists()) {
      alert(`O P.A. ${pa} já está em uso por outro usuário.`);
      return;
    }
  } catch (error) {
    console.error("Erro ao verificar usuário:", error);
    alert("Erro de conexão. Tente novamente.");
    return;
  }

  if (["supervisao_civil", "supervisao_militar", "supervisao_cobom"].includes(state.selectedRole)) {
    const password = UI.elements.supervisorPasswordInput.value.trim();
    if (password.toLowerCase() !== SUPERVISOR_PASSWORDS[state.selectedRole].toLowerCase()) {
      alert("Senha incorreta. A senha correta é: " + SUPERVISOR_PASSWORDS[state.selectedRole].toUpperCase());
      return;
    }
  }

  await Auth.enterChat(name, pa, state.selectedRole);
});

UI.elements.chatCloseBtn.addEventListener("click", Auth.logout);

UI.elements.logoutBtn.addEventListener("click", Auth.logout);

UI.elements.clearChatBtn.addEventListener("click", () => {
  UI.clearMessages(); // Only clears from screen, not from database
});

UI.elements.chatMinimizeBtn.addEventListener("click", UI.hideChatOverlay);
UI.elements.floatingChatBtn.addEventListener("click", UI.showChatOverlay);

UI.elements.messageForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = UI.elements.messageInput.value.trim().toUpperCase();
  const imageFile = UI.elements.imageInput.files[0];
  
  await Chat.sendMessage(text, imageFile);
  
  UI.elements.messageInput.value = "";
  UI.elements.imageInput.value = "";
});

let currentBroadcastTarget = null;

// Listener for Target Selection to sync with filter
if (UI.elements.targetSelect) {
  UI.elements.targetSelect.addEventListener("change", (e) => {
     const value = e.target.value;
     
     if (value === 'all' || value === 'broadcast_atendentes') {
       // Broadcast mode: Open modal
       currentBroadcastTarget = value;
       UI.setChatFilter(null); // Clear any filter (also resets dropdown to empty/select...)
       UI.showBroadcastModal();
     } else if (value) {
       // Target specific user: Filter view and lock selection
       UI.setChatFilter(value);
     } else {
       // Reset
       UI.setChatFilter(null);
     }
  });
}

if (UI.elements.resetFilterBtn) {
  UI.elements.resetFilterBtn.addEventListener("click", () => {
    UI.setChatFilter(null);
  });
}

if (UI.elements.confirmBroadcastBtn) {
  UI.elements.confirmBroadcastBtn.addEventListener("click", async () => {
    const text = UI.elements.broadcastMessageInput.value.trim().toUpperCase();
    if (!text) {
      alert("Por favor, digite a mensagem.");
      return;
    }
    
    // Disable button to prevent double send
    UI.elements.confirmBroadcastBtn.disabled = true;
    
    await Chat.sendMessage(text, null, currentBroadcastTarget);
    
    UI.elements.confirmBroadcastBtn.disabled = false;
    UI.elements.broadcastMessageInput.value = "";
    UI.hideBroadcastModal();
  });
}

if (UI.elements.cancelBroadcastBtn) {
  UI.elements.cancelBroadcastBtn.addEventListener("click", () => {
    UI.hideBroadcastModal();
    UI.elements.broadcastMessageInput.value = "";
    currentBroadcastTarget = null;
  });
}

// Request notification permission
if ('Notification' in window && Notification.permission === 'default') {
  Notification.requestPermission();
}

// Auto-login check
window.addEventListener('load', async () => {
  const savedSession = localStorage.getItem('chatUserSession');
  if (savedSession) {
    try {
      const session = JSON.parse(savedSession);
      if (session.name && session.pa && session.role) {
        await Auth.enterChat(session.name, session.pa, session.role);
      }
    } catch (e) {
      console.error("Erro ao restaurar sessão:", e);
      localStorage.removeItem('chatUserSession');
    }
  }
});

// Cleanup expired messages every 5 minutes
setInterval(() => {
  if (state.currentUser) {
    Chat.cleanupExpiredMessages();
  }
}, 5 * 60 * 1000);

// Sound alert controls
if (UI.elements.soundAlertToggle) {
  UI.elements.soundAlertToggle.addEventListener('change', (e) => {
    state.soundAlertEnabled = e.target.checked;
    UI.elements.soundAlertSettings.classList.toggle('hidden', !e.target.checked);
  });
}

if (UI.elements.soundAlertDelay) {
  UI.elements.soundAlertDelay.addEventListener('change', (e) => {
    state.soundAlertDelay = parseInt(e.target.value);
  });
}

// Audit modal
if (UI.elements.auditBtn) {
  UI.elements.auditBtn.addEventListener('click', () => {
    UI.elements.auditModal.classList.remove('hidden');
    UI.elements.auditPassword.value = '';
    UI.elements.auditFilters.classList.add('hidden');
    UI.elements.auditResults.classList.add('hidden');
  });
}

if (UI.elements.auditPassword) {
  UI.elements.auditPassword.addEventListener('input', (e) => {
    if (e.target.value.toLowerCase() === 'stqall') {
      UI.elements.auditFilters.classList.remove('hidden');
      
      // Set default date range to today
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
      
      UI.elements.auditStartDate.valueAsDate = startOfDay;
      UI.elements.auditEndDate.valueAsDate = endOfDay;
    } else {
      UI.elements.auditFilters.classList.add('hidden');
    }
  });
}

// Store filtered messages globally for PDF generation
let currentAuditMessages = [];

if (UI.elements.generateAuditBtn) {
  UI.elements.generateAuditBtn.addEventListener('click', async () => {
    const startDate = new Date(UI.elements.auditStartDate.value).getTime();
    const endDate = new Date(UI.elements.auditEndDate.value).getTime();
    const supervisorType = UI.elements.auditSupervisorType.value;
    const paFilter = UI.elements.auditPA.value.trim();
    
    if (!startDate || !endDate) {
      alert('Por favor, selecione o período.');
      return;
    }
    
    if (endDate < startDate) {
      alert('A data final deve ser posterior à data inicial.');
      return;
    }
    
    // Fetch all messages from Firebase
    const { get, ref } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js");
    const { database } = await import('./firebase-config.js');
    
    const messagesRef = ref(database, 'messages');
    const snapshot = await get(messagesRef);
    
    const allMessages = [];
    snapshot.forEach((childSnapshot) => {
      allMessages.push({
        id: childSnapshot.key,
        ...childSnapshot.val()
      });
    });
    
    console.log('Total messages in database:', allMessages.length);
    
    // Filter messages - improved logic
    let filteredMessages = allMessages.filter(msg => {
      if (!msg.timestamp) return false;
      
      const msgTime = new Date(msg.timestamp).getTime();
      if (msgTime < startDate || msgTime > endDate) return false;
      
      // If supervisor type is selected, filter by it
      if (supervisorType) {
        const isSupervisorMessage = msg.fromRole === supervisorType;
        const isToSupervisor = msg.supervisorType === supervisorType;
        
        if (!isSupervisorMessage && !isToSupervisor) {
          return false;
        }
      }
      
      // If PA filter is set, filter by it
      if (paFilter) {
        const paMatch = msg.from === paFilter || msg.target === paFilter;
        if (!paMatch) return false;
      }
      
      return true;
    });
    
    console.log('Filtered messages:', filteredMessages.length);
    currentAuditMessages = filteredMessages;
    
    // Sort by timestamp
    filteredMessages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    
    // Display results
    UI.elements.auditResultsContent.innerHTML = '';
    
    if (filteredMessages.length === 0) {
      UI.elements.auditResultsContent.innerHTML = '<p style="text-align:center;color:#999;padding:20px;">Nenhuma mensagem encontrada para os critérios selecionados.</p>';
    } else {
      if (!paFilter && supervisorType) {
        // Group by PA conversation when no specific PA filter
        const conversationsByPA = {};
        
        filteredMessages.forEach(msg => {
          // Determine the PA (not the supervisor)
          let paKey = null;
          if (msg.fromRole === supervisorType) {
            // Supervisor sent message, PA is target
            if (msg.target && msg.target !== 'all' && msg.target !== 'broadcast_atendentes') {
              paKey = msg.target;
            }
          } else if (msg.supervisorType === supervisorType) {
            // PA sent message to this supervisor type
            paKey = msg.from;
          }
          
          if (paKey) {
            if (!conversationsByPA[paKey]) {
              conversationsByPA[paKey] = [];
            }
            conversationsByPA[paKey].push(msg);
          }
        });
        
        // Display grouped conversations
        Object.keys(conversationsByPA).sort().forEach(pa => {
          const conversationDiv = document.createElement('div');
          conversationDiv.style.marginBottom = '24px';
          conversationDiv.style.padding = '16px';
          conversationDiv.style.background = 'var(--gray-50)';
          conversationDiv.style.borderRadius = '12px';
          conversationDiv.style.border = '2px solid var(--primary)';
          
          const conversationHeader = document.createElement('div');
          conversationHeader.style.fontWeight = '700';
          conversationHeader.style.fontSize = '14px';
          conversationHeader.style.marginBottom = '12px';
          conversationHeader.style.color = 'var(--primary-dark)';
          conversationHeader.textContent = `Conversa com P.A ${pa}`;
          conversationDiv.appendChild(conversationHeader);
          
          conversationsByPA[pa].forEach(msg => {
            const msgDiv = document.createElement('div');
            msgDiv.className = 'audit-message';
            msgDiv.style.marginBottom = '8px';
            
            const date = new Date(msg.timestamp);
            const dateStr = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
            
            const isSupervisorMsg = msg.fromRole === supervisorType;
            
            const header = document.createElement('div');
            header.className = 'audit-message-header';
            header.textContent = `${dateStr} - ${isSupervisorMsg ? 'SUPERVISOR' : 'ATENDENTE'} (${msg.fromName || 'Usuário'})`;
            
            const body = document.createElement('div');
            body.className = 'audit-message-body';
            body.textContent = msg.text || '[Imagem]';
            
            msgDiv.appendChild(header);
            msgDiv.appendChild(body);
            
            conversationDiv.appendChild(msgDiv);
          });
          
          UI.elements.auditResultsContent.appendChild(conversationDiv);
        });
      } else {
        // Display individual messages
        filteredMessages.forEach(msg => {
          const msgDiv = document.createElement('div');
          msgDiv.className = 'audit-message';
          
          const header = document.createElement('div');
          header.className = 'audit-message-header';
          header.textContent = `${msg.fromName || 'Usuário'} (P.A ${msg.from}) → ${msg.target === 'all' ? 'TODOS' : msg.targetName ? `${msg.targetName} (P.A ${msg.target})` : `P.A ${msg.target}`}`;
          
          const body = document.createElement('div');
          body.className = 'audit-message-body';
          body.textContent = msg.text || '[Imagem]';
          
          const meta = document.createElement('div');
          meta.className = 'audit-message-meta';
          const date = new Date(msg.timestamp);
          meta.textContent = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
          
          if (msg.readBy && msg.readBy.length > 0) {
            meta.textContent += ` • Lida por: ${msg.readBy.join(', ')}`;
          }
          
          msgDiv.appendChild(header);
          msgDiv.appendChild(body);
          msgDiv.appendChild(meta);
          
          UI.elements.auditResultsContent.appendChild(msgDiv);
        });
      }
    }
    
    UI.elements.auditResults.classList.remove('hidden');
    
    // Show PDF button if there are results
    const pdfBtn = document.getElementById('generatePdfBtn');
    if (pdfBtn) {
      pdfBtn.style.display = filteredMessages.length > 0 ? 'block' : 'none';
    }
  });
}

// PDF Generation
const generatePdfBtn = document.getElementById('generatePdfBtn');
if (generatePdfBtn) {
  generatePdfBtn.addEventListener('click', async () => {
    if (currentAuditMessages.length === 0) {
      alert('Nenhuma mensagem para gerar PDF.');
      return;
    }
    
    // Import jsPDF from CDN
    const jsPDF = (await import('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/+esm')).default;
    
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 15;
    const maxWidth = pageWidth - (margin * 2);
    let yPosition = margin;
    
    // Title
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Relatório de Auditoria', margin, yPosition);
    yPosition += 10;
    
    // Date range
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    const startDate = new Date(UI.elements.auditStartDate.value);
    const endDate = new Date(UI.elements.auditEndDate.value);
    doc.text(`Período: ${startDate.toLocaleDateString('pt-BR')} - ${endDate.toLocaleDateString('pt-BR')}`, margin, yPosition);
    yPosition += 7;
    
    if (UI.elements.auditSupervisorType.value) {
      const supType = UI.elements.auditSupervisorType.options[UI.elements.auditSupervisorType.selectedIndex].text;
      doc.text(`Tipo: ${supType}`, margin, yPosition);
      yPosition += 7;
    }
    
    if (UI.elements.auditPA.value.trim()) {
      doc.text(`P.A: ${UI.elements.auditPA.value.trim()}`, margin, yPosition);
      yPosition += 7;
    }
    
    doc.text(`Total de mensagens: ${currentAuditMessages.length}`, margin, yPosition);
    yPosition += 10;
    
    // Messages
    const sortedMessages = [...currentAuditMessages].sort((a, b) => 
      new Date(a.timestamp) - new Date(b.timestamp)
    );
    
    doc.setFontSize(9);
    
    sortedMessages.forEach((msg, index) => {
      // Check if we need a new page
      if (yPosition > pageHeight - 30) {
        doc.addPage();
        yPosition = margin;
      }
      
      const date = new Date(msg.timestamp);
      const dateStr = `${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR')}`;
      
      doc.setFont('helvetica', 'bold');
      const header = `[${dateStr}] ${msg.fromName || 'Usuário'} (P.A ${msg.from})`;
      const headerLines = doc.splitTextToSize(header, maxWidth);
      doc.text(headerLines, margin, yPosition);
      yPosition += headerLines.length * 5;
      
      doc.setFont('helvetica', 'normal');
      const messageText = msg.text || '[Imagem]';
      const messageLines = doc.splitTextToSize(`→ ${messageText}`, maxWidth);
      doc.text(messageLines, margin, yPosition);
      yPosition += messageLines.length * 5;
      
      if (msg.target) {
        const target = msg.target === 'all' ? 'TODOS' : 
                       msg.target === 'broadcast_atendentes' ? 'TODOS ATENDENTES' :
                       `P.A ${msg.target}`;
        doc.setFont('helvetica', 'italic');
        doc.text(`Para: ${target}`, margin, yPosition);
        yPosition += 5;
      }
      
      yPosition += 3; // Space between messages
    });
    
    // Save PDF
    const filename = `relatorio_${startDate.toISOString().split('T')[0]}_${endDate.toISOString().split('T')[0]}.pdf`;
    doc.save(filename);
  });
}

if (UI.elements.closeAuditResultsBtn) {
  UI.elements.closeAuditResultsBtn.addEventListener('click', () => {
    UI.elements.auditResults.classList.add('hidden');
  });
}

if (UI.elements.cancelAuditBtn) {
  UI.elements.cancelAuditBtn.addEventListener('click', () => {
    UI.elements.auditModal.classList.add('hidden');
  });
}