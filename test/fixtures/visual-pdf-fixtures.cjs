const {deflateSync}=require('node:zlib');
function pdfFixture({pages=2,scanned=false,padding=0,form=false}={}){
 const objects=[],add=value=>{objects.push(Buffer.isBuffer(value)?value:Buffer.from(value));return objects.length;};
 const catalog=add(''),tree=add(''),font=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'),pageIds=[],widgets=[];
 for(let index=0;index<pages;index++){
  let image=0;if(scanned){const pixels=Buffer.alloc(120*160*3);for(let i=0;i<pixels.length;i+=3){pixels[i]=index%2?30:180;pixels[i+1]=index%2?100:40;pixels[i+2]=index%2?200:30;}const compressed=deflateSync(pixels);image=add(Buffer.concat([Buffer.from(`<< /Type /XObject /Subtype /Image /Width 120 /Height 160 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`),compressed,Buffer.from('\nendstream')]));}
  const lines=Array.from({length:45},(_,line)=>`BT /F1 10 Tf 20 ${760-line*16} Td (Contract clause ${index*45+line+1}) Tj ET`).join('\n');
  const commands=scanned?'q 600 0 0 800 0 0 cm /Im1 Do Q':`${index%2?'0.1 0.4 0.8':'0.1 0.6 0.2'} rg 0 0 600 30 re f\n0 0 0 rg\n${lines}`;
  const stream=add(`<< /Length ${Buffer.byteLength(commands)} >>\nstream\n${commands}\nendstream`);
  let annotation='';
  if(form){
    const paint='1 1 1 rg 0 0 190 42 re f 0 0 0 RG 0 0 190 42 re S 0 0 0 rg BT /F1 16 Tf 7 14 Td (Sample form value) Tj ET';
    const appearance=add(`<< /Type /XObject /Subtype /Form /BBox [0 0 190 42] /Resources << /Font << /F1 ${font} 0 R >> >> /Length ${paint.length} >>\nstream\n${paint}\nendstream`);
    const widget=add(`<< /Type /Annot /Subtype /Widget /FT /Tx /T (Field ${index+1}) /V (Sample form value) /Rect [40 570 230 612] /AP << /N ${appearance} 0 R >> /F 4 >>`);
    widgets.push(widget);annotation=`/Annots [${widget} 0 R]`;
  }
  pageIds.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 ${font} 0 R >> ${image?`/XObject << /Im1 ${image} 0 R >>`:''} >> /Contents ${stream} 0 R ${annotation} >>`));
 }
 if(padding)add(Buffer.concat([Buffer.from(`<< /Length ${padding} >>\nstream\n`),Buffer.alloc(padding,32),Buffer.from('\nendstream')]));
 objects[catalog-1]=Buffer.from(`<< /Type /Catalog /Pages ${tree} 0 R ${form?`/AcroForm << /Fields [${widgets.map(id=>`${id} 0 R`).join(' ')}] >>`:''} >>`);objects[tree-1]=Buffer.from(`<< /Type /Pages /Kids [${pageIds.map(id=>id+' 0 R').join(' ')}] /Count ${pages} >>`);
 const chunks=[Buffer.from('%PDF-1.4\n')],offsets=[0];let length=chunks[0].length;
 objects.forEach((object,index)=>{offsets.push(length);const bytes=Buffer.concat([Buffer.from(`${index+1} 0 obj\n`),object,Buffer.from('\nendobj\n')]);chunks.push(bytes);length+=bytes.length;});
 const xref=length;chunks.push(Buffer.from(`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>String(offset).padStart(10,'0')+' 00000 n ').join('\n')}\ntrailer\n<< /Size ${objects.length+1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`));return Buffer.concat(chunks);
}
module.exports={pdfFixture};
