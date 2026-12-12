import React, { useState } from 'react';
import { 
  UserPlus, 
  Trash2, 
  Edit2, 
  Shield, 
  ShieldAlert, 
  ShieldCheck, 
  Search,
  X,
  Check,
  User as UserIcon,
  ChevronRight,
  CheckCheck,
  LayoutDashboard,
  Users,
  Settings,
  FileSpreadsheet
} from 'lucide-react';
import { User } from '../types/auth';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

interface UserManagementProps {
  users: User[];
  onUpdateUsers: (users: User[]) => void;
}

export const UserManagement: React.FC<UserManagementProps> = ({ users, onUpdateUsers }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Form state
  const [formData, setFormData] = useState<Partial<User>>({
    name: '',
    username: '',
    password: '',
    role: 'Cashier',
    permissions: {
      canEdit: false,
      canDelete: false,
      canSettle: false,
      canEditExchangeRate: false,
      canAccessLayout: false,
      canAccessUsers: false,
      canAccessSettings: false,
      canAccessReporting: false,
      canAccessRawAudit: false
    }
  });

  const roles: ('Administrator' | 'Editor' | 'Cashier')[] = ['Administrator', 'Editor', 'Cashier'];

  const setRole = (role: 'Administrator' | 'Editor' | 'Cashier') => {
    const defaultPermissions = 
      role === 'Administrator' ? { 
        canEdit: true, 
        canDelete: true, 
        canSettle: true,
        canEditExchangeRate: true,
        canAccessLayout: true,
        canAccessUsers: true,
        canAccessSettings: true,
        canAccessReporting: true,
        canAccessRawAudit: true
      } :
      role === 'Editor' ? { 
        canEdit: true, 
        canDelete: true, 
        canSettle: true,
        canEditExchangeRate: true,
        canAccessLayout: false,
        canAccessUsers: false,
        canAccessSettings: false,
        canAccessReporting: true,
        canAccessRawAudit: false
      } :
      { 
        canEdit: false, 
        canDelete: false, 
        canSettle: false,
        canEditExchangeRate: false,
        canAccessLayout: false,
        canAccessUsers: false,
        canAccessSettings: false,
        canAccessReporting: false,
        canAccessRawAudit: false
      };
      
    setFormData(prev => ({
      ...prev,
      role,
      permissions: defaultPermissions
    }));
  };

  const togglePermission = (key: keyof NonNullable<User['permissions']>) => {
    setFormData(prev => ({
      ...prev,
      permissions: {
        ...(prev.permissions || { 
          canEdit: false, 
          canDelete: false, 
          canSettle: false,
          canEditExchangeRate: false,
          canAccessLayout: false,
          canAccessUsers: false,
          canAccessSettings: false,
          canAccessReporting: false,
          canAccessRawAudit: false
        }),
        [key]: !prev.permissions?.[key]
      }
    }));
  };

  const filteredUsers = users.filter(u => 
    u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.username.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleOpenModal = (user?: User) => {
    if (user) {
      setEditingUser(user);
      setFormData({
        ...user,
        permissions: {
          canEdit: false,
          canDelete: false,
          canSettle: false,
          canEditExchangeRate: false,
          canAccessLayout: false,
          canAccessUsers: false,
          canAccessSettings: false,
          canAccessReporting: false,
          canAccessRawAudit: false,
          ...user.permissions 
        }
      });
    } else {
      setEditingUser(null);
      setFormData({
        name: '',
        username: '',
        password: '',
        role: 'Cashier',
        permissions: {
          canEdit: false,
          canDelete: false,
          canSettle: false,
          canEditExchangeRate: false,
          canAccessLayout: false,
          canAccessUsers: false,
          canAccessSettings: false,
          canAccessReporting: false,
          canAccessRawAudit: false
        }
      });
    }
    setIsModalOpen(true);
  };

  const handleSave = () => {
    if (!formData.name || !formData.username || !formData.password) {
      alert("Please fill all required fields.");
      return;
    }

    let updatedUsers: User[];
    if (editingUser) {
      updatedUsers = users.map(u => u.id === editingUser.id ? { ...u, ...formData } as User : u);
    } else {
      const newUser: User = {
        ...formData,
        id: `u_${Date.now()}`,
      } as User;
      updatedUsers = [...users, newUser];
    }

    onUpdateUsers(updatedUsers);
    setIsModalOpen(false);
  };

  const handleDelete = (id: string) => {
    if (users.length <= 1) {
      alert("Cannot delete the last user.");
      return;
    }
    if (window.confirm("Are you sure you want to delete this user?")) {
      onUpdateUsers(users.filter(u => u.id !== id));
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'Administrator': return <ShieldCheck className="w-4 h-4 text-emerald-500" />;
      case 'Editor': return <Shield className="w-4 h-4 text-blue-500" />;
      default: return <UserIcon className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">Team Management</h2>
          <p className="text-slate-500 font-medium">Manage staff accounts and permissions</p>
        </div>
        <button 
          onClick={() => handleOpenModal()}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 px-5 rounded-xl transition-all shadow-lg shadow-blue-200 active:scale-95"
        >
          <UserPlus className="w-5 h-5" />
          <span>Add New Staff</span>
        </button>
      </div>

      <div className="relative group">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-500 transition-colors" />
        <input 
          type="text"
          placeholder="Search by name or username..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full pl-12 pr-4 py-4 bg-white border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-100 focus:border-blue-400 outline-none transition-all font-medium text-slate-900 shadow-sm"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredUsers.map((user) => (
          <motion.div 
            layout
            key={user.id}
            className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm hover:shadow-xl hover:shadow-slate-200/50 transition-all group relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 p-4 opacity-0 group-hover:opacity-100 transition-opacity flex gap-2">
              <button 
                onClick={() => handleOpenModal(user)}
                className="p-2 bg-slate-50 hover:bg-blue-50 text-slate-400 hover:text-blue-600 rounded-xl transition-all"
              >
                <Edit2 className="w-4 h-4" />
              </button>
              <button 
                onClick={() => handleDelete(user.id)}
                className="p-2 bg-slate-50 hover:bg-red-50 text-slate-400 hover:text-red-600 rounded-xl transition-all"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-14 h-14 bg-slate-50 rounded-2xl flex items-center justify-center text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-600 transition-colors">
                <UserIcon className="w-7 h-7" />
              </div>
              <div className="flex-grow">
                <h3 className="font-bold text-slate-900 text-lg leading-tight">{user.name}</h3>
                <p className="text-slate-400 text-sm font-medium mb-3">@{user.username}</p>
                
                <div className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider",
                  user.role === 'Administrator' ? "bg-emerald-50 text-emerald-600" :
                  user.role === 'Editor' ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
                )}>
                  {getRoleIcon(user.role)}
                  {user.role}
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white rounded-[32px] w-full max-w-lg shadow-2xl relative z-10 overflow-hidden"
            >
              <div className="p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-blue-100 rounded-2xl flex items-center justify-center text-blue-600">
                    {editingUser ? <Edit2 className="w-6 h-6" /> : <UserPlus className="w-6 h-6" />}
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight">
                      {editingUser ? "Edit Account" : "Add New Account"}
                    </h3>
                    <p className="text-slate-500 text-sm font-medium">
                      {editingUser ? "Update credentials and permissions" : "Register a new staff member"}
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="p-2 hover:bg-slate-100 rounded-xl transition-colors text-slate-400 hover:text-slate-900"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="p-8 space-y-6">
                <div className="grid grid-cols-1 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">Full Name</label>
                    <input 
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                      className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all font-bold text-slate-900"
                      placeholder="e.g. John Doe"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">Username</label>
                      <input 
                        type="text"
                        value={formData.username}
                        onChange={(e) => setFormData({...formData, username: e.target.value})}
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all font-bold text-slate-900"
                        placeholder="john_d123"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">Password</label>
                      <input 
                        type="password"
                        value={formData.password}
                        onChange={(e) => setFormData({...formData, password: e.target.value})}
                        className="w-full px-5 py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-4 focus:ring-blue-50 focus:border-blue-400 outline-none transition-all font-bold text-slate-900"
                        placeholder="••••••••"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">System Role</label>
                    <div className="grid grid-cols-3 gap-3">
                      {roles.map((role) => (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setRole(role)}
                          className={cn(
                            "flex flex-col items-center gap-2 p-4 rounded-2xl border-2 transition-all group",
                            formData.role === role
                              ? "bg-blue-50 border-blue-600 text-blue-600"
                              : "bg-white border-slate-100 text-slate-400 hover:border-slate-300"
                          )}
                        >
                          {getRoleIcon(role)}
                          <span className="text-[10px] font-black uppercase tracking-tight">{role}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 pt-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">Action Permissions</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { key: 'canEdit', label: 'Edit Invoice', icon: Edit2 },
                        { key: 'canDelete', label: 'Delete Invoice', icon: Trash2 },
                        { key: 'canSettle', label: 'Settlement', icon: CheckCheck },
                        { key: 'canEditExchangeRate', label: 'Ex. Rate', icon: Edit2 }
                      ].map(({ key, label, icon: Icon }) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => togglePermission(key as any)}
                          className={cn(
                            "flex items-center gap-2 p-3 rounded-xl border-2 transition-all",
                            formData.permissions?.[key as keyof NonNullable<User['permissions']>]
                              ? "bg-emerald-50 border-emerald-500 text-emerald-700"
                              : "bg-white border-slate-100 text-slate-400 hover:border-slate-200"
                          )}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase tracking-tight">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4 pt-2">
                    <label className="text-xs font-black text-slate-400 uppercase tracking-widest px-1">Sidebar Permissions</label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { key: 'canAccessLayout', label: 'Layout', icon: LayoutDashboard },
                        { key: 'canAccessUsers', label: 'Users', icon: Users },
                        { key: 'canAccessSettings', label: 'Settings', icon: Settings },
                        { key: 'canAccessReporting', label: 'Reporting', icon: FileSpreadsheet },
                        { key: 'canAccessRawAudit', label: 'Raw Audit', icon: ShieldAlert }
                      ].map(({ key, label, icon: Icon }) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => togglePermission(key as any)}
                          className={cn(
                            "flex items-center gap-2 p-3 rounded-xl border-2 transition-all",
                            formData.permissions?.[key as keyof NonNullable<User['permissions']>]
                              ? "bg-blue-50 border-blue-500 text-blue-700"
                              : "bg-white border-slate-100 text-slate-400 hover:border-slate-200"
                          )}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-[10px] font-bold uppercase tracking-tight">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-8 bg-slate-50 border-t border-slate-100 flex gap-4">
                <button 
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-4 bg-white border border-slate-200 text-slate-600 font-bold rounded-2xl hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSave}
                  className="flex-2 py-4 bg-slate-900 text-white font-bold rounded-2xl hover:bg-slate-800 transition-all shadow-xl shadow-slate-200 flex items-center justify-center gap-2"
                >
                  <Check className="w-5 h-5" />
                  <span>Save Account</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
