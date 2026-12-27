using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace EverNear {
 public class PairReply { public string token {get;set;} public string id {get;set;} public string name {get;set;} }
 public class MediaItem { public string id {get;set;} public string name {get;set;} public string mime {get;set;} public long size {get;set;} public string url {get;set;} public int position {get;set;} }
 public class Manifest { public string id {get;set;} public string name {get;set;} public string mode {get;set;} public int seconds {get;set;} public string fit {get;set;} public bool muted {get;set;} public string revision {get;set;} public List<MediaItem> items {get;set;} }
 public static class Program {
  [STAThread] public static void Main() {
   ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
   var app=new Application(); app.ShutdownMode=ShutdownMode.OnMainWindowClose; app.Run(new Player());
  }
 }
 public class Player : Window {
  string Server;
  public class SavedDevice { public string server {get;set;} public string token {get;set;} }
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
  readonly string home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"EverNearStandalone");
  readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=2097152};
  readonly HttpClient http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}){Timeout=TimeSpan.FromSeconds(90)};
  readonly DispatcherTimer syncTimer=new DispatcherTimer(), slideTimer=new DispatcherTimer();
  readonly Grid root=new Grid(); readonly Image photo=new Image(); readonly MediaElement video=new MediaElement();
  readonly TextBlock message=new TextBlock(); readonly TextBlock hint=new TextBlock(); readonly StackPanel center=new StackPanel();
  TextBox codeBox,serverBox; Button connect; string token; Manifest manifest; int index=-1; bool syncing=false,playing=false,closing=false;
  string Cache {get{return Path.Combine(home,"cache");}} string TokenPath {get{return Path.Combine(home,"device.dat");}} string ManifestPath{get{return Path.Combine(home,"manifest.json");}}
  public Player(){
   Title="EverNear Player"; Width=750; Height=480; MinWidth=460; MinHeight=320; Background=Brushes.Black;
   WindowStartupLocation=WindowStartupLocation.CenterScreen; Content=root;
   root.Children.Add(photo); root.Children.Add(video); video.LoadedBehavior=MediaState.Manual;video.UnloadedBehavior=MediaState.Manual;video.Stretch=Stretch.Uniform;
   photo.Visibility=Visibility.Collapsed;video.Visibility=Visibility.Collapsed;
   center.HorizontalAlignment=HorizontalAlignment.Center;center.VerticalAlignment=VerticalAlignment.Center;center.MaxWidth=520;center.Margin=new Thickness(24);
   root.Children.Add(center); message.Foreground=Brushes.White; message.FontSize=26;message.TextAlignment=TextAlignment.Center; message.TextWrapping=TextWrapping.Wrap;
   hint.Foreground=new SolidColorBrush(Color.FromRgb(165,190,208));hint.FontSize=15;hint.TextAlignment=TextAlignment.Center;hint.Margin=new Thickness(8);hint.TextWrapping=TextWrapping.Wrap;
   center.Children.Add(message);center.Children.Add(hint);
   syncTimer.Interval=TimeSpan.FromSeconds(20);syncTimer.Tick+=async(s,e)=>await Sync();
   slideTimer.Tick+=(s,e)=>Next();
   video.MediaEnded+=(s,e)=>{if(playing&&video.Visibility==Visibility.Visible)Next();};
   video.MediaFailed+=(s,e)=>{if(playing&&video.Visibility==Visibility.Visible)Schedule(2);};
   video.MediaOpened+=(s,e)=>{if(playing&&video.Visibility==Visibility.Visible)Schedule(1800);};
   KeyDown+=(s,e)=>{if(e.Key==Key.Escape)Close();};
   Closed+=(s,e)=>{closing=true;syncTimer.Stop();slideTimer.Stop();StopVideo();SetThreadExecutionState(0x80000000);http.Dispose();};
   Loaded+=async(s,e)=>await Start();
  }
  async Task Start(){
   try{Directory.CreateDirectory(home);Directory.CreateDirectory(Cache);
    if(File.Exists(TokenPath)){var saved=json.Deserialize<SavedDevice>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(TokenPath),null,DataProtectionScope.CurrentUser)));Server=ValidateServer(saved.server);token=saved.token;}
   }catch{token=null;}
   if(String.IsNullOrEmpty(token)||String.IsNullOrEmpty(Server)){ShowPair();return;}
   FullScreen();try{if(File.Exists(ManifestPath)){Manifest local=json.Deserialize<Manifest>(File.ReadAllText(ManifestPath));if(Valid(local)&&AllCached(local)){manifest=local;PlayManifest();}}}catch{}
   if(manifest==null)ShowMessage("Connecting to EverNear","Checking your display for media…");
   syncTimer.Start();await Sync();
  }
  void FullScreen(){WindowStyle=WindowStyle.None;ResizeMode=ResizeMode.NoResize;WindowState=WindowState.Maximized;Topmost=true;SetThreadExecutionState(0x80000003);}
  void ShowMessage(string title,string detail){center.Children.Clear();center.Children.Add(message);center.Children.Add(hint);message.Text=title;hint.Text=detail;center.Visibility=Visibility.Visible;}
  string ValidateServer(string input){
   Uri uri;if(!Uri.TryCreate((input??"").Trim(),UriKind.Absolute,out uri)||uri.Scheme!=Uri.UriSchemeHttps||String.IsNullOrEmpty(uri.Host)||!String.IsNullOrEmpty(uri.UserInfo)||uri.AbsolutePath!="/"||!String.IsNullOrEmpty(uri.Query)||!String.IsNullOrEmpty(uri.Fragment))throw new Exception("Enter your HTTPS portal address only (for example, https://your-project.pages.dev).");
   return uri.GetLeftPart(UriPartial.Authority);
  }
  void ShowPair(){
   playing=false;slideTimer.Stop();syncTimer.Stop();StopVideo();photo.Visibility=Visibility.Collapsed;video.Visibility=Visibility.Collapsed;
   Topmost=false;WindowState=WindowState.Normal;WindowStyle=WindowStyle.SingleBorderWindow;ResizeMode=ResizeMode.CanResize;SetThreadExecutionState(0x80000000);
   ShowMessage("Connect your display","Enter your Cloudflare-hosted portal address and a one-time pairing code from that portal.");
   center.Children.Add(new TextBlock{Text="Portal address",Foreground=Brushes.White,Margin=new Thickness(0,8,0,4)});
   serverBox=new TextBox{Text=Server??"",FontSize=16,MaxLength=254,Padding=new Thickness(8),Margin=new Thickness(0,0,0,8)};
   center.Children.Add(serverBox);
   center.Children.Add(new TextBlock{Text="Pairing code",Foreground=Brushes.White,Margin=new Thickness(0,4,0,0)});
   codeBox=new TextBox{FontSize=24,MaxLength=20,Margin=new Thickness(0,12,0,12),Padding=new Thickness(12),HorizontalContentAlignment=HorizontalAlignment.Center};
   connect=new Button{Content="Pair display",Padding=new Thickness(19,12,19,12),FontSize=16,Background=new SolidColorBrush(Color.FromRgb(37,109,102)),Foreground=Brushes.White};
   center.Children.Add(codeBox);center.Children.Add(connect);connect.Click+=async(s,e)=>await Pair();
   codeBox.KeyDown+=async(s,e)=>{if(e.Key==Key.Enter)await Pair();};serverBox.Focus();
  }
  async Task Pair(){
   if(!connect.IsEnabled)return;connect.IsEnabled=false;hint.Text="Connecting…";
   try{
    Server=ValidateServer(serverBox.Text);
    var payload=json.Serialize(new Dictionary<string,string>{{"code",codeBox.Text.Trim()}});
    using(var req=new HttpRequestMessage(HttpMethod.Post,Server+"/api/device/pair")){
     req.Content=new StringContent(payload,Encoding.UTF8,"application/json");
     using(var r=await http.SendAsync(req)){string text=await r.Content.ReadAsStringAsync();if(!r.IsSuccessStatusCode)throw new Exception("Pairing failed. Check the code or generate a new one.");var reply=json.Deserialize<PairReply>(text);
      if(String.IsNullOrEmpty(reply.token)||reply.token.Length!=64)throw new Exception("Invalid device response.");
      token=reply.token;Atomic(TokenPath,ProtectedData.Protect(Encoding.UTF8.GetBytes(json.Serialize(new SavedDevice{server=Server,token=token})),null,DataProtectionScope.CurrentUser));
     }
    }
    ClearMedia();FullScreen();ShowMessage("Connected","Downloading your playlist…");syncTimer.Start();await Sync();
   }catch(Exception ex){hint.Text=ex.Message;connect.IsEnabled=true;}
  }
  void Atomic(string path,byte[] content){string tmp=path+".new";File.WriteAllBytes(tmp,content);if(File.Exists(path))File.Replace(tmp,path,null);else File.Move(tmp,path);}
  HttpRequestMessage Get(string path){var req=new HttpRequestMessage(HttpMethod.Get,Server+path);req.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);return req;}
  async Task Sync(){
   if(syncing||closing||String.IsNullOrEmpty(token))return;syncing=true;
   try{
    Manifest next;
    using(var req=Get("/api/device/manifest"))using(var r=await http.SendAsync(req)){
     if(r.StatusCode==HttpStatusCode.Unauthorized){Revoke();return;}r.EnsureSuccessStatusCode();next=json.Deserialize<Manifest>(await r.Content.ReadAsStringAsync());
    }
    if(!Valid(next))throw new Exception("Invalid playlist.");
    if(manifest!=null&&next.revision==manifest.revision&&AllCached(next))return;
    foreach(var m in next.items){if(!IsCached(m)){if(manifest==null||manifest.items.Count==0)ShowMessage("Syncing media",m.name);await Download(m);}}
    if(closing)return;Atomic(ManifestPath,Encoding.UTF8.GetBytes(json.Serialize(next)));
    manifest=next;PlayManifest();Prune(next);
   }catch(Exception ex){if(!closing&&!String.IsNullOrEmpty(token)&&(manifest==null||manifest.items.Count==0))ShowMessage("Waiting for content","Check the portal and Wi-Fi. "+ex.Message);}
   finally{syncing=false;}
  }
  bool Valid(Manifest m){if(m==null||m.items==null||m.items.Count>100||m.seconds<3||m.seconds>300||String.IsNullOrEmpty(m.revision))return false;long total=0;foreach(var item in m.items){Guid id;if(!Guid.TryParse(item.id,out id)||item.url!="/api/device/media/"+item.id||item.size<=0||item.size>41943040||String.IsNullOrEmpty(Ext(item.mime)))return false;total+=item.size;}return total<=536870912;}
  string Ext(string mime){switch(mime){case "image/jpeg":return ".jpg";case "image/png":return ".png";case "image/gif":return ".gif";case "image/bmp":return ".bmp";case "video/mp4":return ".mp4";case "video/quicktime":return ".mov";default:return "";}}
  string Local(MediaItem m){return Path.Combine(Cache,m.id+Ext(m.mime));}
  bool IsCached(MediaItem m){try{return File.Exists(Local(m))&&new FileInfo(Local(m)).Length==m.size;}catch{return false;}}
  bool AllCached(Manifest m){foreach(var i in m.items)if(!IsCached(i))return false;return true;}
  async Task Download(MediaItem m){
   string path=Local(m),tmp=path+".part";
   try{
    using(var req=Get(m.url))using(var r=await http.SendAsync(req,HttpCompletionOption.ResponseHeadersRead)){
     if(r.StatusCode==HttpStatusCode.Unauthorized){Revoke();throw new Exception("Device no longer paired.");}r.EnsureSuccessStatusCode();
     using(var input=await r.Content.ReadAsStreamAsync())using(var output=new FileStream(tmp,FileMode.Create,FileAccess.Write,FileShare.None,65536,true)){
      byte[] buffer=new byte[65536];long total=0;int count;while((count=await input.ReadAsync(buffer,0,buffer.Length))>0){total+=count;if(total>m.size)throw new IOException("Media size mismatch.");await output.WriteAsync(buffer,0,count);}if(total!=m.size)throw new IOException("Incomplete media download.");
     }
    }
    if(File.Exists(path))File.Delete(path);File.Move(tmp,path);
   }finally{try{if(File.Exists(tmp))File.Delete(tmp);}catch{}}
  }
  void Revoke(){token=null;try{File.Delete(TokenPath);}catch{}ClearMedia();ShowPair();}
  void ClearMedia(){playing=false;slideTimer.Stop();StopVideo();photo.Source=null;manifest=null;try{File.Delete(ManifestPath);}catch{}try{foreach(var f in Directory.GetFiles(Cache))File.Delete(f);}catch{}}
  void Prune(Manifest m){var keep=new HashSet<string>(StringComparer.OrdinalIgnoreCase);foreach(var item in m.items)keep.Add(Local(item));try{foreach(var f in Directory.GetFiles(Cache))if(!keep.Contains(f))try{File.Delete(f);}catch{}}catch{}}
  void PlayManifest(){slideTimer.Stop();playing=false;StopVideo();photo.Source=null;photo.Visibility=Visibility.Collapsed;video.Visibility=Visibility.Collapsed;index=-1;
   if(manifest==null||manifest.items.Count==0){ShowMessage(manifest==null?"EverNear":manifest.name,"No media yet. Add photos or videos from your web portal.");return;}
   playing=true;center.Visibility=Visibility.Collapsed;Next();
  }
  void StopVideo(){try{video.Stop();video.Close();video.Source=null;}catch{}}
  void Schedule(int s){slideTimer.Stop();slideTimer.Interval=TimeSpan.FromSeconds(s);slideTimer.Start();}
  void Next(){
   slideTimer.Stop();if(!playing||manifest==null||manifest.items.Count==0)return;StopVideo();photo.Source=null;photo.Visibility=Visibility.Collapsed;video.Visibility=Visibility.Collapsed;
   index=(index+1)%manifest.items.Count;var m=manifest.items[index];var path=Local(m);var stretch=manifest.fit=="cover"?Stretch.UniformToFill:Stretch.Uniform;
   try{
    if(m.mime.StartsWith("image/")){var img=new BitmapImage();img.BeginInit();img.CacheOption=BitmapCacheOption.OnLoad;img.UriSource=new Uri(path);img.EndInit();img.Freeze();photo.Stretch=stretch;photo.Source=img;photo.Visibility=Visibility.Visible;Schedule(manifest.seconds);}
    else{video.Stretch=stretch;video.IsMuted=manifest.muted;video.Source=new Uri(path);video.Visibility=Visibility.Visible;video.Play();Schedule(15);}
   }catch{Schedule(2);}
  }
 }
}
